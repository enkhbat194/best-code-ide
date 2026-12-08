# Package 02 — Workspace cleanup and governed self-development foundation

Base: f4a04768f9b8f031489a9931b00b5fadc8190901 (PR #102, 14/14 live NVIDIA checks).

## Scope
- Chat first; Mission retained; 4B test and diagnostic cards grouped under Settings; branch cleanup, diff, and legacy validation collapsed. Nothing is deleted merely because it looks unfamiliar.
- One explicit BestCode project selection in Settings, preserving the auth token. Provider display reflects selection; empty historical assistant bubbles are not rendered. Local files/Preview are described accurately.
- Expose existing repository tree/read/search/status and owner-confirmed working-branch creation / single-file patch staging through a narrow PWA adapter. Existing server-side approvals remain authoritative. No automatic merge, deploy, credential changes or approval tools.
- Protect local workspace replacement and explicit file staging with confirmation. No paid provider changes.

## Next gates
1. CI and phone smoke: select connection, chat, local files, Preview, Changes and read own repository.
2. Self-development: prove branch and SHA-pinned patch approval; wire task-scoped execution and existing commit/push/test/draft-PR tools with enforced approval, self-audit and automated tests (independent review optional under BC-R19 v2.0.1).
3. Preview feedback: run isolated code, collect source-authenticated runtime errors and bounded results; do not claim build is runtime success.
4. Durable mission runner and resume; no background capability asserted until tested.
5. Inventory old Workers and branches with live traffic/dependencies before deletion. No destructive infrastructure cleanup in this PR.

This is a foundation, not autonomous self-update completion.

## Delivery iteration
- REST and MCP task dispatch share one implementation. Approval-bound CI tasks record expected commit SHA and actual workflow run SHA; PR gate rechecks exact branch, operation, workflow, GitHub run and success. Legacy tasks without SHA evidence cannot qualify.
- Owner-only Changes button advances commit, push, build, test, draft PR one bounded stage at a time. It does not grant approvals or merge/deploy. Working branch is selected after confirmed creation.
- Current staging remains single-file; atomic multi-file semantic approval, server-side lease/retry recovery and full live end-to-end proof remain required. No production changes or deleted infrastructure.

## Autonomous core iteration
- Legacy owner-authenticated gateway offers bounded multi-file patch/create staging, one immutable approval, exact branch and per-file SHA, aggregate risk and content checks. Not added to subscription bounded-write allowlist. File deletion remains separately approval-gated.
- Foreground owner delivery loops through existing server states with bounded polling, exact evidence gates and per-operation browser lock when available. Closing the app pauses client execution; reopening Changes and pressing Continue resumes persisted backend states. Deterministic CI task ID avoids duplicate dispatch records; exact already-pushed SHA allows recovery after lost push response. Lost dispatch/PR response and server-side execution lease recovery are not yet complete.
- Repair context exposes only structured compiler/test locations, not raw logs. Owner can start a repair request directly from the failed operation, switching to NVIDIA AI Chat without copying text. The model receives structured diagnostics and can prepare a fresh approval; autonomous retry after failure, runtime preview and live repair are not yet proven.
- BC-R19 unchanged; no merge or deploy, no paid provider.

## Autonomous preview iteration
- Shared sandbox message shape, exact frame and opaque origin validation; local-only automatic browser preview allows up to 12 selected source files, three attempts, bounded diagnostic output, and owner confirmation. Existing manual Preview remains available for external packages/Python. Strict automatic CSP blocks external subresources/connect/forms; iframe is not a hardened compute sandbox, self-navigation or synchronous loops remain limitations. No arbitrary terminal, background runtime, or secret-bearing code is allowed by design.
- Owner-only preview-run endpoint stores only job IDs, hashed scope/source, attempt state/timestamps and error/warning counts in existing ApprovalStore transaction; no source or raw console logs. Resume with explicit job ID and same local scope; expired attempt can be marked interrupted before a new attempt. Browser observation does not constitute functional/CI evidence. Runtime repair is local and bounded by agent iteration limit; GitHub changes still require approval. BC-R19 unchanged. No paid services.

- Added Chrome-based CI smoke using existing runner browser and mocked owner checkpoint transport: deliberate JS failure, source correction, CSS load, same-job retry, persisted-state readback, stop on success and CSP-blocked connection. It does not use NVIDIA or production credentials; it tests the real browser path, not model-driven repair or iPhone behavior. Automatic preview is not a general untrusted-code execution service.

## Final audit corrections
- Fixed public approval response mismatch: canonical prepared_commit_sha, prepared_commit_url, pushed_at, pr_number and pr_url now available; previous aliases retained. This fixes foreground resume after push and PR link readback.
- New batch approvals are immutable even with one file; approval requires the exact displayed review version. No batch diff exceeds the 100,000-character per-file public review limit. UI disables approval for truncated diff, including legacy operations. Existing legacy single-file API compatibility is retained; this is not a general solution to all concurrent legacy approval races.
- BC-R19 remains active. No production deploy or merge authorization requested or presumed. See SELF_DEVELOPMENT_E2E.md for live acceptance procedure and blockers.
