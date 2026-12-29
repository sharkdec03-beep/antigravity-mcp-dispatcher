# Contributing

Open an issue before starting a large change. Small, focused pull requests are welcome.

1. Use Node.js 22 or later.
2. Run `npm run check`.
3. Include regression tests for protocol, lifecycle and security changes.
4. Keep the side panel self-contained, and use supported native worker protocols. Do not add CDP, DOM injection, unrestricted shell commands or automatic approval of privileged operations.
5. Describe the real CLI and host versions tested in the PR.

Never commit credentials, personal paths, prompts, logs or real agent transcripts. Report vulnerabilities privately to the maintainer rather than posting an exploit or secrets to a public issue.
