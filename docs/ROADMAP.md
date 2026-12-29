# Development checkpoint

## v0.1.0 — developer preview

- [x] Open MCP Apps UI resource with Antigravity side-pane metadata.
- [x] Codex App Server and DSH ACP adapters.
- [x] Parallel admission, bounded events and cancellation.
- [x] Explicit DSH next-turn follow-ups instead of unsupported live steering.
- [x] Local-only transport and narrow path routing.

## v0.2 — multi-AI research preview

- [x] Fixture-tested API adapters and explicit provider consent.
- [x] Independent parallel proposals, selected lead synthesis and reviewed handoff.
- [x] Bound request time, output, session concurrency and memory history.
- [ ] Real authenticated provider and Antigravity MCP Apps testing.
- [ ] Durable state and isolated concurrent worktrees; review before integration.
- [ ] Failure-injection, stress tests, accessibility and cross-platform CI.

See the [v1.0 release tracker](https://github.com/sharkdec03-beep/antigravity-mcp-dispatcher/issues/1).

## v0.3 — lead-first task collaboration preview

- [x] Lead plans a validated dependency graph and assigns selected providers.
- [x] Automatic/manual bounded parallelism and model allowlist selection.
- [x] Dependency output sharing, failure blocking, final review and human-reviewed handoff.
- [x] Request ID deduplication and opt-in local state snapshots; forced-process
  interruption tested without automatic replay.
- [x] 100 simulated mixed-provider workflow runs (700 fixture requests).
- [ ] Real credentialed smoke tests for every provider and real Antigravity host.
- [ ] Isolated autonomous implementation worktrees and explicit merge review.
- [ ] Green cross-platform CI and final security/UX acceptance.

## Next milestones

1. Run protocol fixtures and review failures; use them as the baseline for future edits.
2. Validate the real plugin with `agy plugin validate --strict .` and install it in an actual Antigravity App.
3. Test genuine Codex and DSH runs without unsafe approvals; record tested versions.
4. Add deterministic session persistence and restart recovery, preserving the native session ownership boundary.
5. Add explicit human approval/elicitation UI, per-session workspace isolation, task export and log redaction.
6. Investigate DSH-supported live steering only when exposed by a stable native protocol. Do not substitute browser debugging.
7. Tag and publish a release after real-host validation.

If resuming work later, start with `git status`, `npm run check`, and the README's limitations. Keep the project independently implemented. Do not represent a simulated test as real-host validation.
