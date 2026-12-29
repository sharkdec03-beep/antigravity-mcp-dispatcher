# AI Team — experimental developer branch

The AI Team MCP App uses a local MCP server to coordinate a lead and dependent text/code
deliverables. It is not an authenticated or certified integration with any consumer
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
3. Select 2–5 configured providers and one as lead. Choose model versions if
   multiple are configured. Use Automatic or Manual worker allocation.
4. Read and accept the external data-sharing and API-charge notice. Start.
5. Monitor assigned tasks, dependencies and the lead review. Partial failures remain visible.
6. Optionally review and explicitly authorize sending the brief and plan to a
   local Codex/DSH worker through the existing dispatcher.

## Workflow control

The lead makes one bounded planning request and returns a JSON task graph with
unique IDs and dependencies only on earlier tasks. Invalid plans fail closed.
Ready tasks run concurrently, receive their own assignment and completed dependency
results, and the lead makes one final review request. Failed dependencies block
downstream work; other independent tasks can still complete. No automatic retries,
unbounded agent loops, or provider substitutions.

- Automatic: up to three simultaneous instances per provider, determined by the
  number of assigned tasks, capped at six concurrently per workflow.
- Manual: select zero to three instances per provider, one to six total; zero
  means a provider cannot receive worker tasks (it can still be lead).
- Choose a task cap from 3, 6 or 12 in the panel (1–12 via tool). Maximum request
  count is task cap + 2, not a currency budget. Actual API charges vary.
- Two in-flight workflows, 20 retained runs, 60-second provider deadlines and
  bounded response sizes. The legacy advisory tools remain separate.
- Set optional comma-separated model allowlists by appending S to the existing
  model variable, e.g. `DISPATCHER_OPENAI_MODELS`. Up to 20 configured choices
  are exposed per provider; one model per provider per workflow. Each instance
  uses that same model and credential.

Cancellation aborts local HTTP requests but cannot guarantee that a provider stops
processing or waives charges. Repeating a request ID with identical configuration
returns the existing retained workflow instead of submitting another paid call.

### Optional restart recovery

Set `DISPATCHER_STATE_DIR` to an absolute private local directory, used by only
one MCP server instance at a time. The server writes bounded JSON snapshots with
atomic replacement and records request intent before sending a provider call.
On restart, unfinished workflows become interrupted, never automatically replayed.
This is opt-in because the snapshots store briefs and results in plaintext; use
OS permissions and encrypted storage if appropriate. Local worker tasks and the
legacy advisory tool remain memory-only. Recovery preserves state, not live calls.

## Security and costs

- Provider calls send the brief to the lead and assigned workers; dependent
  workers receive completed dependency deliverables, and the lead receives
  successful worker results plus failure statuses. Only share material you are authorized to disclose.
- Each provider's API billing, quotas, data handling and regional availability
  apply. A consumer subscription alone does not establish API access.
- Keys go to fixed HTTPS provider endpoints; redirects are rejected, raw API
  errors are not shown, known configured keys are redacted from responses.
  Deliberate credential leakage or encoded secrets cannot be ruled out.
- API workers do not directly access local files or execute commands. Their
  generated text is untrusted. A human must review before worker dispatch.
- Workflow snapshots are not an append-only audit log. No automatic worktree
  isolation, multi-agent file editing or exact currency cost accounting yet.

## Provider references

- [OpenAI Chat Completions](https://platform.openai.com/docs/api-reference/chat/create)
- [Gemini OpenAI compatibility](https://ai.google.dev/gemini-api/docs/openai)
- [xAI API](https://docs.x.ai/)
- [Anthropic Messages](https://docs.anthropic.com/en/api/messages)
- [DeepSeek API](https://api-docs.deepseek.com/)

Provider requests are fixture-tested, not authenticated live tests. Individual
model limits and supported fields may vary. Real-host compatibility and live
provider smoke tests are mandatory before a stable release.
