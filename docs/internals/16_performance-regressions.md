# Performance regression checks

These checks run with the ordinary tests:

| Checks                 | Run                                                          | Source                                                                                     |
| :--------------------- | :----------------------------------------------------------- | :----------------------------------------------------------------------------------------- |
| Thread payload budgets | `vp test run` on the server benchmarks                       | [`apps/server/benchmarks`](../../apps/server/benchmarks)                                   |
| Wire transfer (RX+TX)  | `vp test run` on the server benchmarks                       | [`apps/server/benchmarks`](../../apps/server/benchmarks)                                   |
| Client efficiency      | `vp test run` on the client benchmarks                       | [`packages/client-runtime/benchmarks`](../../packages/client-runtime/benchmarks)           |
| Web startup chunks     | `node apps/web/scripts/verify-eager-chunks.ts` after a build | [`apps/web/scripts/verify-eager-chunks.ts`](../../apps/web/scripts/verify-eager-chunks.ts) |

## Wire and payload budgets

Payload budgets are enforced in
[`transferBudgetV2.integration.test.ts`](../../apps/server/benchmarks/transferBudgetV2.integration.test.ts)
(whose opt-in objects are typed `Required` against contracts so new client opt-ins must be tested).
Broad bidirectional (RX + TX) wire transfer across real HTTP, SSE, and WebSocket handlers (in both `remote` compressed and
`uncompressed` modes) is enforced in
[`wireTransferBenchmark.integration.test.ts`](../../apps/server/benchmarks/wireTransferBenchmark.integration.test.ts),
and client-side subscription, prefetch, Ack, and refetch efficiency is enforced in
[`wireEfficiency.test.ts`](../../packages/client-runtime/benchmarks/wireEfficiency.test.ts). Run
them whenever you change wire schemas, RPC streaming, compression, config/settings/shell sync, or
client query/subscription wiring.

Core wire invariants:

- **Bounded windows.** Cold opens, history pages, and resume catch-ups enforce byte and row bounds
  before decoding full payloads, and exclude finished runs and duplicate message tables outside the
  active window.
- **Skipped rows are a gap, not a load.** Reaching an old entry by loading every row after it costs
  seconds on a long thread, so a client that sends `detach` gets the page around the entry and
  records the rows it skipped as a gap
  ([`threadHistoryMerge.ts`](../../packages/client-runtime/src/state/threadHistoryMerge.ts)). A
  cold open whose newest turn is longer than the window does the same for a client that accepts
  `historyGapCursor`: it gets the turn's prompt, a gap, and the turn's latest rows. Only a timeline
  that draws gaps may ask: the chat view does (`TimelineHistoryGaps`).
  Pages beside a gap are placed by turn-item ordinal, so the server never detaches a thread that
  shows a fork's ancestry. Rows below a jump's gap can start mid-run, with their prompt unloaded.
- **No raw tool bodies on thread snapshots.** Raw command output, dynamic-tool result bodies, and
  inline file-change bodies are omitted at the wire boundary (diffs and explicit transcript exports
  fetch full data on demand).
- **Live command output bypasses orchestration events.** Adapters stream raw command output to
  [`CommandOutputHub`](../../apps/server/src/orchestration-v2/CommandOutputHub.ts) ahead of event
  ingestion, and clients subscribe only while a command row is expanded. Never route output deltas
  through `turn_item.updated`—a busy command would flood the event store and stall every thread.
- **Incremental shell sync.** Initial shells send active navigation rows only (omitting archived
  rows, idle subagents, and older settled threads), and resumes send deltas rather than full
  snapshots.

## Persistence and background work invariants

- Event-store sequence cursors and startup recovery candidate selection must seek indexes rather
  than scan retained history or decode completed threads just to discover no work remains.
- Trace and provider logs must use asynchronous, serialized writes and rotation—synchronous appends
  stall the server event loop on slow disks (especially Windows).
- Background awareness and settlement work must coalesce per thread and ignore high-frequency
  transcript/tool-output deltas.
