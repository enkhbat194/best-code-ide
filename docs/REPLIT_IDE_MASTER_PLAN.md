# BestCode — phone-first IDE recovery plan
Owner direction: real IDE, not decorative UI. Existing protections and BC-R19 v2.0.1 remain. No new paid service. Base b0a9bd0329a6607708c3b53f6fad9384e5bf72b6.
P01 candidate: Markdown subset rendered safely; immediate composer acceptance, progress stages, bounded NVIDIA-only retries before tool execution, recovery prompt from persisted chat/tool metadata (verify current state, no blind replay). Startup automatic destructive workspace import removed; AI local deletion explicitly confirmed. Browser regression checks use mocked provider, not live NVIDIA or iPhone. Exact network failure cause still unproven. Recovery is NOT a durable server runner or exact resume.
P02 NEXT: isolated local workspaces, autosave and verified versioned cloud backup, transactional import, restore on new device. Preserve all existing files and chats; migrate rather than clear.
P03: complete SHA-pinned GitHub clone/import including binary files, create private repository with owner permission, sync/diff/commit; preserve branch gates.
P04: hierarchical file explorer, tabs, rename/move/search/trash.
P05: real isolated runtime, terminal, exit codes, package installation, Node/Python/server and linked preview; research viable existing/free compute, never fabricate shell.
P06: adaptive context with full project access, durable execution/checkpoints, measured usage; no arbitrary token starvation.
P07: simple Projects/AI/Code/Run/Settings; remove diagnostic clutter from primary UX while retaining protections.
Acceptance: actual calculator creation, visible live preview and calculation tests, recovery after interrupted network, save/reopen, restore cloud backup, GitHub create/import, second project isolation; live iPhone test required. Backend rollback plan failure remains separate release risk. No merge/deploy until owner authorization and CI review.
