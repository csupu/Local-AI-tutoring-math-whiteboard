# Local AI with Ollama

This is optional. The built-in reader and the step checker already work without it.

1. Install [Ollama](https://ollama.com) and start it.
2. Download a model that reads images. In a terminal:

   ```
   ollama pull gemma4:12b
   ```

3. In MathTutor open **AI providers**, choose Ollama and press **Connect**. Setup also finds a running Ollama by itself.

MathTutor never downloads a model without showing its size and asking.

| Your graphics memory | Suggestion | Download |
|---|---|---|
| None, or under 6 GB | The built-in reader, with a free cloud tutor if you want one | 8 MB |
| 8 GB | `qwen3.5:4b` (not tested by us for handwriting) | 3.3 GB |
| 12 GB or more | `gemma4:12b`, the best local reader in our tests | 8.0 GB |

These sizes are the download. A running model needs more memory than that. If a model doesn't fit, Ollama runs part of it on the processor and replies become slow.

**Slow first reply?** Loading a model takes several seconds, sometimes 20 or more. MathTutor asks Ollama to keep it loaded for 20 minutes.

**Using Ollama from the website.** In the Windows app open Settings, **This computer**, and pair the site's address. Enter the address and code it shows on the website's Ollama card. Your browser may ask for permission to reach your local network.
