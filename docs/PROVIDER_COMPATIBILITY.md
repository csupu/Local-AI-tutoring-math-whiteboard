# Provider compatibility

Rules and prices checked against the providers' own pages on December 24, 2026.

| Provider | Model list | Text | Pictures | Streaming | Stop | Tested how |
|---|---|---|---|---|---|---|
| Built-in reader | n/a | n/a | Pen strokes | n/a | Yes | Real use |
| Ollama 0.40.24 | Yes | Yes | Yes | Yes | Yes | Real use with gemma4:12b, Qwen3.5 and qwen3-vl:4b |
| Compatible server | Yes | Yes | Yes | Yes | Yes | Stand-in server only |
| Gemini | Yes | Yes | Yes | Yes | Yes | **Not tried with a real key** |
| OpenRouter | Yes | Yes | By model | Yes | Yes | **Not tried with a real account** |
| OpenAI API | Yes | Yes | Yes | Yes | Yes | **Not tried with a real key** |
| Claude API | Yes | Yes | Yes | Yes | Yes | **Not tried with a real key** |
| OpenCode | Yes | Yes | By model | Yes | Yes | **Not tried with a real key** |
| ChatGPT Plus or Pro | Yes | Yes | Yes | Yes | Yes | **Sign-in not tried with a real account** |
| Copy and paste | n/a | Yes | Yes | n/a | n/a | Steps tested, websites not opened |

"Yes" for an untried provider means the code follows its documentation and passes tests with stand-in replies.

## Notes

- **ChatGPT.** [OpenAI's flow for locally run apps](https://developers.openai.com/siwc/token-sharing-open-source) covers Plus and Pro. It is off on websites.
- **Claude.** Free, Pro and Max sign-in is not allowed in other apps. A key from the Claude Console works.
- **Gemini.** Uses Google's OpenAI-compatible address. Free use has limits that change, and Google may use the content to improve products.
- **OpenRouter.** Free models allowed 20 requests a minute and 50 a day when checked.
- **OpenCode.** Free models work only inside OpenCode, so a key with a balance is needed.
- **qwen3-vl:4b** ignores the setting that turns thinking off. MathTutor works around it, but it was the weakest reader in our test.
