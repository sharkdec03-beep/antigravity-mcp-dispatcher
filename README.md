# Antigravity MCP Dispatcher

**Native MCP App side panel for Antigravity: dispatch, steer and monitor Codex CLI / DeepSeek Harness concurrently (zero CDP).**

> Experimental multi-AI development branch (v0.3.0-dev.0). No affiliation with Google, OpenAI or DeepSeek.

Dispatch Console is a local, dependency-free Node.js MCP server and a single-file interface embedded in the Antigravity App through the official MCP Apps extension. It does not connect to a browser debugging port, patch the application, inject into its DOM, or start an HTTP listener.

## AI Team (experimental)

Choose a lead AI (OpenAI, Gemini, Grok, Claude or DeepSeek), select the team and model versions, and enter one project brief. The lead generates a validated dependency graph, assigns workers, and reviews completed deliverables. Automatic allocation scales to the workload; manual allocation sets 0–3 parallel instances per provider, up to six total per workflow. The team generates text/code deliverables, not direct edits to the repository. A human can review and dispatch the result to a local Codex/DSH worker.

Provider access requires individual API credentials and explicit consent; see [setup and limits](docs/MULTI_AI.md). No live provider or real Antigravity validation has been completed. This branch is a development preview, not v1.0 stable. The [release gate tracker](https://github.com/sharkdec03-beep/antigravity-mcp-dispatcher/issues/1) remains open.

## What works in the initial implementation

| Capability | Codex | DeepSeek Harness |
| --- | --- | --- |
| Dispatch and monitor locally | App Server JSON-RPC | ACP v1 |
| Concurrent tasks | Up to four total, independently owned subprocesses | Up to four total |
| In-flight steering | Native `turn/steer` | Not supported by standard ACP |
| Follow-up while running | Immediate steer | Queued for the next turn in the same session |
| Cancellation | `turn/interrupt` | `session/cancel` |
| Tool approvals | Denied by default | Rejected by default |

The event stream includes assistant text, task status, selected tool lifecycle updates and usage where supplied. This preview is **not** a full terminal, a full transcript viewer, or a native session restore mechanism. Logs are bounded and kept only in memory for the lifetime of the MCP server. It does not show private model reasoning. AI Team workflow history has separate, opt-in local restart recovery.

## Install locally

Requirements:

- Antigravity **App** with MCP Apps support (the CLI and IDE may use the text tools without the side panel).
- Node.js 22+.
- An installed, authenticated `codex` CLI with `app-server`, and/or `dsh` with the `acp` profile. Configure credentials using each CLI's official instructions.
- A dedicated directory containing the projects you allow agents to access.

```sh
git clone https://github.com/sharkdec03-beep/antigravity-mcp-dispatcher.git
cd antigravity-mcp-dispatcher
# To try the experimental AI Team workflow, explicitly checkout feature/multi-ai-team.
npm test
agy plugin validate --strict .
agy plugin install .
```

Enable the plugin in Antigravity, and set **Allowed workspace root** to an absolute directory such as your dedicated projects folder. Open the side panel from the Plugins menu, or ask the agent to call `open_dispatch_console`.

For manual MCP configuration, set `command` to `node`, `args` to the absolute path of `src/server.mjs`, and `env.DISPATCHER_ROOT` to the absolute allowed root. For nonstandard CLI locations, set `DISPATCHER_CODEX_BIN` or `DISPATCHER_DSH_BIN` to an executable path through the trusted local process environment.

### Use

1. Choose Codex or DeepSeek Harness.
2. Enter a subdirectory relative to the configured root (or `.`).
3. Enter task instructions and dispatch. Launch another task to work concurrently.
4. Click a task's row to monitor its events.
5. Send a follow-up (native steer for Codex; queued next-turn for DSH) or cancel.

Do not dispatch multiple writing tasks into the same worktree unless you are prepared to reconcile their changes. Prefer separate Git worktrees.

## How it works

```mermaid
flowchart LR
  A[Antigravity App] -->|MCP stdio| S[Dispatcher]
  A <-->|MCP Apps postMessage bridge| U[Side panel]
  S -->|JSON-RPC stdio| C[Codex app-server]
  S -->|ACP stdio| D[DSH acp]
```

- `src/server.mjs`: MCP transport and tool/resource registration.
- `src/dispatcher.mjs`: bounded task lifecycle, workspace validation and logs.
- `src/adapters.mjs`: native Codex and ACP adapters.
- `src/rpc.mjs`: child process JSON-RPC framing.
- `ui/console.html`: self-contained UI. No external JavaScript, CSS or network requests.

## Security and limitations

Local execution is inherently privileged. Only install in a trusted host. The dispatcher uses canonical path checks, explicit root configuration, bounded concurrency, no shell expansion, and fail-closed approval handling. This is not an OS sandbox: the actual worker's permissions, network access, external tools and filesystem reads depend on its own configuration. Codex uses workspace-write and no escalations; DSH honors its configured permission policy. Review each worker's policy before execution. The dispatcher never supplies tokens or requests unrestricted access.

Prompts and event text may contain sensitive content. They are exposed to the MCP host, retained in bounded memory, and not uploaded by the local dispatcher itself. The optional AI Team sends explicitly approved briefs and proposals to selected external APIs. The workers may send prompts and context to their configured providers. Cancellation can leave file modifications in place. Stopped or failed workers are not automatically replayed.

The server and bridge are implemented from public protocol documentation, with local automated tests using simulated native workers. A real Antigravity installation and authenticated provider run have not been validated in this development environment. Do not treat this as production software.

## Development

```sh
npm run check
```

See [architecture and validation](docs/ARCHITECTURE.md), [project checkpoint](docs/ROADMAP.md) and [contribution guide](CONTRIBUTING.md).

## Acknowledgements

This is an independent implementation inspired by [Lyl101010/antigravity-codex-monitor](https://github.com/Lyl101010/antigravity-codex-monitor). It does not contain that repository's source code, assets or interface.

Protocol references:

- [Google Antigravity MCP Apps](https://antigravity.google/docs/mcp-apps/)
- [Antigravity plugin development](https://antigravity.google/docs/build-plugins/)
- [MCP Apps (SEP-1865)](https://modelcontextprotocol.io/seps/1865-mcp-apps-interactive-user-interfaces-for-mcp)
- [Codex App Server](https://learn.chatgpt.com/docs/app-server)
- [DeepSeek Harness ACP](https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/acp/acp/README.md)

MIT licensed.
