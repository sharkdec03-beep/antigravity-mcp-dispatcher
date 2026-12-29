# Development checkpoint

## v0.1.0 — developer preview

- [x] Open MCP Apps UI resource with Antigravity side-pane metadata.
- [x] Codex App Server and DSH ACP adapters.
- [x] Parallel admission, bounded events and cancellation.
- [x] Explicit DSH next-turn follow-ups instead of unsupported live steering.
- [x] Local-only transport and narrow path routing.

## Next milestones

1. Run protocol fixtures and review failures; use them as the baseline for future edits.
2. Validate the real plugin with `agy plugin validate --strict .` and install it in an actual Antigravity App.
3. Test genuine Codex and DSH runs without unsafe approvals; record tested versions.
4. Add deterministic session persistence and restart recovery, preserving the native session ownership boundary.
5. Add explicit human approval/elicitation UI, per-session workspace isolation, task export and log redaction.
6. Investigate DSH-supported live steering only when exposed by a stable native protocol. Do not substitute browser debugging.
7. Tag and publish a release after real-host validation.

If resuming work later, start with `git status`, `npm run check`, and the README's limitations. Keep the project independently implemented. Do not represent a simulated test as real-host validation.
