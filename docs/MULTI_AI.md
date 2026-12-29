# AI Team — experimental developer branch

The AI Team MCP App uses a local MCP server to coordinate independent, text-only
advisers. It is not an authenticated or certified integration with any consumer
chat application. No browser/CDP or screen automation is required.

## Configure and try it

Choose compatible chat/text model IDs from each provider's current API
documentation (not consumer UI names). Configure only the providers you intend
to use in the trusted environment of the MCP server process.

| Provider | Dedicated server-only credential variable | Model variable |
| --- | --- | --- |
| OpenAI API / ChatGPT-family models | DISPATCHER_TEAM_OPENAI_API_KEY | DISPATCHER_OPENAI_MODEL |
| Google Gemini | DISPATCHER_TEAM_GEMINI_API_KEY | DISPATCHER_GEMINI_MODEL |
| xAI Grok | DISPATCHER_TEAM_XAI_API_KEY | DISPATCHER_GROK_MODEL |
| Anthropic Claude | DISPATCHER_TEAM_ANTHROPIC_API_KEY | DISPATCHER_CLAUDE_MODEL |
| DeepSeek | DISPATCHER_TEAM_DEEPSEEK_API_KEY | DISPATCHER_DEEPSEEK_MODEL |

Set these via the local host's secure environment configuration. Do not paste
keys into project briefs, source files, GitHub, screenshots, or chat histories.
The server must actually receive the variables; check the provider status when
opening the AI Team console. Existing local coding CLI credentials are separate.
Dedicated team credential variables are excluded from worker subprocess
environments. This is not an OS-level process isolation guarantee.

1. Open the AI Team via the MCP tool `open_team_console`.
2. Enter a brief with no credentials or confidential project material.
3. Select 2–4 configured advisers and one of them as the lead.
4. Read and accept the external data-sharing and API-charge notice. Start.
5. Read each adviser's outcome and the combined plan. Partial failures remain visible.
6. Optionally review and explicitly authorize sending the brief and plan to a
   local Codex/DSH worker through the existing dispatcher.

The advisers run concurrently, then the selected lead receives the brief and
available proposals for one synthesis request. Up to five provider calls per
session, two in-flight team sessions, 20 retained runs, 60-second request
deadlines and bounded response sizes. There is no automatic paid retry.
Cancellation aborts local HTTP requests but cannot guarantee the provider stops
processing or waives charges. A provider failure is not silently substituted.

## Security and costs

- Provider calls send the brief to all chosen providers; the lead also receives
  successful peer proposals. Only share material you are authorized to disclose.
- Each provider's API billing, quotas, data handling and regional availability
  apply. A consumer subscription alone does not establish API access.
- Keys go to fixed HTTPS provider endpoints; redirects are rejected, raw API
  errors are not shown, known configured keys are redacted from responses.
  Deliberate credential leakage or encoded secrets cannot be ruled out.
- Advisers do not directly access local files or execute commands. Their
  generated text is untrusted. A human must review before worker dispatch.
- Memory-only state is not restart recovery. No automatic worktree isolation,
  multi-agent file editing, durable audit log or cost accounting yet.

## Provider references

- [OpenAI Chat Completions](https://platform.openai.com/docs/api-reference/chat/create)
- [Gemini OpenAI compatibility](https://ai.google.dev/gemini-api/docs/openai)
- [xAI API](https://docs.x.ai/)
- [Anthropic Messages](https://docs.anthropic.com/en/api/messages)
- [DeepSeek API](https://api-docs.deepseek.com/)

Provider requests are fixture-tested, not authenticated live tests. Individual
model limits and supported fields may vary. Real-host compatibility and live
provider smoke tests are mandatory before a stable release.
