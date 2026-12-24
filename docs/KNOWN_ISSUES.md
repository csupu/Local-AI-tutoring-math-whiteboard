# Known issues

- **Handwriting is often misread**, more so with cramped writing, mixed letter case and advanced notation. See the [results](RECOGNITION_RESULTS.md).
- The built-in reader can't read sentences. Photos need a model that reads images.
- The step checker covers school algebra and basic calculus. Word problems, proofs, geometry and matrices show as not supported.
- The first check on the plain website took about 8.5 seconds in our test, while the math engine loads.
- Two devices editing the same board at once: the later save wins.
- The first AI reply is slow while a model loads. One photo took 22 seconds, including loading.
- The installer is unsigned, so Windows may warn about it.
- Boards belong to one browser address. `localhost` and `127.0.0.1` count as different.
- Cloud providers have not been tried with real accounts. See [compatibility](PROVIDER_COMPATIBILITY.md).
- The tldraw watermark must stay visible under its license.
