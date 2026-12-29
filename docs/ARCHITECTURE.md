# Architecture and validation

The host discovers `open_dispatch_console`, whose metadata points at a standard MCP Apps HTML resource and declares an Antigravity `aux_pane` entrypoint. The iframe uses the SEP-1865 JSON-RPC bridge to call the server's MCP tools, not the browser DOM or a local HTTP endpoint.

Each task owns a new native worker subprocess; lifecycle is starting → running → completed/failed/cancelled. Worker exit and terminal events release capacity. User cancellation sends the protocol interruption first, then uses a bounded cleanup timeout.

The dispatch server's in-memory registry implements an allowlisted workspace, four concurrent workers, forty retained tasks, five hundred events per task, bounded event text, and cursor-based retrieval. The panel polls snapshots and subsequent events through MCP tools. It renders worker output as text, never as HTML.

Codex uses App Server's init handshake, thread creation, turn start, steer with expected turn ID, and interruption. DSH uses standard ACP v1 session creation and prompting. Because ACP permits one prompt at a time, additional input is queued for the next turn, not falsely reported as mid-turn steering.

## Validation layers

- Unit: canonical workspace checks and bounded concurrency/lifecycle.
- Protocol fixtures: fake native workers implement a representative App Server and ACP flow; no real model calls or credentials.
- Integration: spawn the MCP server, initialize, enumerate tools, fetch the HTML resource and call read-only/error tools.
- Outstanding: real Antigravity App mounting and tests with version-pinned authenticated Codex/DSH installations, Windows process handling and persistence.

See the linked upstream docs in the README for authoritative contracts.
