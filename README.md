# Code Karo 🚀

**Code Karo** is a fast, locally hosted, AI-powered inline code completion engine for Visual Studio Code. It works similarly to GitHub Copilot, but gives you complete privacy by connecting to your own instance of [Ollama](https://ollama.com/).

## Features

- **Inline Suggestions:** Context-aware code completions exactly as you type.
- **Privacy-First:** Your code never leaves your local network (if connected to a local Ollama instance).
- **Multi-Language Support:** Operates natively with any coding language you write in.
- **Lighting Fast:** Employs intelligent debouncing and caching algorithms for instant feedback.

## Requirements

1. Install [Ollama](https://ollama.com/).
2. Pull a code completion model. We recommend `deepseek-coder-v2:latest` or `qwen2.5-coder:7b`.
   ```bash
   ollama run deepseek-coder-v2
   ```
3. Make sure the Ollama server is running in the background.

## Extension Settings

You can fully customize your AI experience through VS Code Settings (`Cmd/Ctrl + ,`) by searching for **Code Karo**:

* `codeKaro.enabled`: Enable/disable inline AI auto-completions.
* `codeKaro.endpoint`: Configure the Ollama API URL. Defaults to `http://127.0.0.1:11434`.
* `codeKaro.model`: Choose which Ollama model to invoke (e.g., `deepseek-coder-v2:latest`, `starcoder2:3b`, etc.).
* `codeKaro.maxTokens`: Adjust the maximum length of generated suggestions.
* `codeKaro.debounceDelay`: Optimize the delay before triggering an API request, balancing speed and resource usage.

## Known Issues

- None tracked at this time. Please report any bugs or feature requests on our repository.

## Release Notes

### 0.0.1
- Initial beta release.

---
**Enjoy writing code privately and securely!**
