import * as vscode from 'vscode';

// ─── Globals for request management ───────────────────────────
let abortController: AbortController | null = null;
let debounceTimer: ReturnType<typeof setTimeout> | null = null;
const responseCache = new Map<string, string>();
const MAX_CACHE_SIZE = 50;

// ─── Activate ─────────────────────────────────────────────────
export function activate(context: vscode.ExtensionContext) {

    const statusBar = vscode.window.createStatusBarItem(
        vscode.StatusBarAlignment.Right, 100
    );
    statusBar.text = "$(sparkle) AI Ready";
    statusBar.show();
    context.subscriptions.push(statusBar);

    const provider: vscode.InlineCompletionItemProvider = {

        async provideInlineCompletionItems(document, position, inlineContext, token) {

            // ── 0. Check if enabled ──────────────────────────
            const config = vscode.workspace.getConfiguration('codeKaro');
            //                                                  ^^^^^^^^
            //                                          MUST match package.json!
            const isEnabled = config.get<boolean>('enabled', true);
            if (!isEnabled) {
                return [];
            }

            // ── 1. Skip empty lines ──────────────────────────
            const currentLine = document.lineAt(position.line).text;
            if (currentLine.trim().length === 0 && position.character === 0) {
                return [];
            }

            // ── 2. Cancel any in-flight request ──────────────
            if (abortController) {
                abortController.abort();
                abortController = null;
            }

            // ── 3. Debounce ──────────────────────────────────
            const debounceDelay = config.get<number>('debounceDelay', 300);

            try {
                await new Promise<void>((resolve, reject) => {
                    if (debounceTimer) {
                        clearTimeout(debounceTimer);
                    }

                    const timerId = setTimeout(() => resolve(), debounceDelay);
                    debounceTimer = timerId;

                    token.onCancellationRequested(() => {
                        clearTimeout(timerId);
                        reject(new Error('cancelled'));
                    });
                });
            } catch {
                return [];
            }

            // ── 4. Check cancellation after debounce ─────────
            if (token.isCancellationRequested) {
                return [];
            }

            // ── 5. Gather context ────────────────────────────
            const prefix = document.getText(
                new vscode.Range(
                    new vscode.Position(Math.max(0, position.line - 50), 0),
                    position
                )
            );

            const suffix = document.getText(
                new vscode.Range(
                    position,
                    new vscode.Position(
                        Math.min(document.lineCount - 1, position.line + 20),
                        Number.MAX_SAFE_INTEGER
                    )
                )
            );

            const language = document.languageId;
            const fileName = document.fileName.split(/[/\\]/).pop() || '';

            // ── 6. Check cache ───────────────────────────────
            const cacheKey = `${language}:${prefix.slice(-200)}`;
            if (responseCache.has(cacheKey)) {
                const cached = responseCache.get(cacheKey)!;
                return [
                    new vscode.InlineCompletionItem(
                        cached,
                        new vscode.Range(position, position)
                    )
                ];
            }

            // ── 7. Make the API call ─────────────────────────
            statusBar.text = "$(loading~spin) AI Thinking...";

            abortController = new AbortController();
            const completion = await getOllamaCompletion(
                prefix,
                suffix,
                language,
                fileName,
                abortController
            );

            statusBar.text = "$(sparkle) AI Ready";

            // ── 8. Return empty if no valid result ───────────
            if (!completion || token.isCancellationRequested) {
                return [];
            }

            // ── 9. Cache the result ──────────────────────────
            if (responseCache.size >= MAX_CACHE_SIZE) {
                const firstKey = responseCache.keys().next().value;
                if (firstKey) {
                    responseCache.delete(firstKey);
                }
            }
            responseCache.set(cacheKey, completion);

            return [
                new vscode.InlineCompletionItem(
                    completion,
                    new vscode.Range(position, position)
                )
            ];
        }
    };

    context.subscriptions.push(
        vscode.languages.registerInlineCompletionItemProvider(
            { pattern: '**' },
            provider
        )
    );
}


// ─── Ollama API Call ──────────────────────────────────────────
async function getOllamaCompletion(
    prefix: string,
    suffix: string,
    language: string,
    fileName: string,
    controller: AbortController          // ← pass the controller, not just signal
): Promise<string | null> {

    try {
        // ── Read config with CORRECT namespace ───────────
        const config = vscode.workspace.getConfiguration('codeKaro');
        //                                                  ^^^^^^^^
        const endpoint = config.get<string>('endpoint', 'http://45.198.59.91:11434');
        const model = config.get<string>('model', 'deepseek-coder-v2:latest');
        const maxTokens = config.get<number>('maxTokens', 128);

        const url = `${endpoint}/api/generate`;

        console.log(`[Code Karo] Calling: ${url} with model: ${model}`);

        // ── Timeout: abort after 8 seconds ───────────────
        const timeoutId = setTimeout(() => {
            controller.abort();       // ← THIS actually works
        }, 8000);

        const res = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify({
                model,
                // prompt: prefix,
                prompt: `
You are a ${language} code completion engine.

Rules:
- Output ONLY valid ${language} code
- No markdown
- No explanations
- No backticks
- Continue naturally

Code context:
${prefix}
`,

                suffix: suffix,
                stream: false,
                options: {
                    temperature: 0.1,
                    top_p: 0.9,
                    num_predict: maxTokens,
                    stop: ['\n\n\n', '```']
                }
            })
        });

        clearTimeout(timeoutId);

        if (!res.ok) {
            console.error(`[Code Karo] HTTP ${res.status}: ${res.statusText}`);
            return null;
        }

        const data: any = await res.json();

        console.log("[Code Karo] Response received, length:", data.response?.length);

        let output: string = data.response || '';

        // ── Clean up model artifacts ─────────────────────
        output = output
            .replace(/```[a-zA-Z]*/g, '')
            .replace(/```/g, '')
            .replace(/<\|fim.*?\|>/g, '')
            .replace(/<\|end.*?\|>/g, '')
            .replace(/^\n+/, '')
            .trimEnd();

        if (output.length === 0 || output.length > 2000) {
            return null;
        }

        return output;

    } catch (err: any) {
        if (err.name === 'AbortError') {
            console.log("[Code Karo] Request aborted (expected)");
        } else {
            console.error("[Code Karo] Error:", err.message);
            vscode.window.showWarningMessage(
                `Code Karo: Cannot connect to Ollama — ${err.message}`
            );
        }
        return null;
    }
}


export function deactivate() {
    if (abortController) {
        abortController.abort();
    }
    if (debounceTimer) {
        clearTimeout(debounceTimer);
    }
    responseCache.clear();
}