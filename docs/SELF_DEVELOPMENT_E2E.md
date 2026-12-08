# BestCode self-development — live acceptance protocol

Status: prepared, NOT RUN. PR #103 is draft. BC-R19 Solo Owner Mode v2.0.1 requires self-audit of exact SHA, no unresolved release-blocking Critical/High findings, passing CI and explicit owner approval before core/critical software merge. Independent AI review is optional. GitHub ruleset 29033073 is reported by owner as requiring PR and CI, not a human reviewer. Self-audit and owner approval remain procedural gates; machine test evidence is separate from AI prose.

## Prerequisites
- Reviewed exact candidate SHA, all CI successful; no unresolved critical production dependency finding.
- Owner-approved deployment and verified backend/frontend release SHA. NVIDIA trial configured and paid providers disabled. Never paste credentials in chat, fixtures or evidence.
- Use owner-authenticated BestCode, project bestcode, initial branch main. No other open delivery on the test branch.
- Dedicated branch agent/selfdev-e2e-<unique>, no changes to main, no deployment from the test task, no workflow/config/auth/secret changes. Use only non-executable documentation fixtures; no changes to existing files.

## Live gate A: repository self-development
Owner task in BestCode AI Chat:
"Read BestCode's current main branch and README.md. Create a dedicated agent/selfdev-e2e-<unique> branch only after asking me. Read the new branch SHA and confirm docs/selfdev-e2e-<unique>-a.md and -b.md are absent. Stage both new docs files together via repository_stage_changes, each containing a short synthetic marker and the observed base commit SHA. Show the single operation ID. Do not approve, commit, push, merge or deploy."

Owner reviews exact complete diff in Changes, verifies two files and branch, then approves only that operation and clicks Continue. Record operation ID, base SHA, commit SHA, build/test task IDs and their GitHub run URLs. Reopen the app during polling, resume the same operation. Require one draft PR with those two files, exact successful workflow run SHAs, no new main commit. Inspect GitHub independently of model claims. Reject any extra files, wrong project, wrong branch or missing CI proof. Do not merge fixture PR; close/delete only with separate owner approval.

## Live gate B: NVIDIA runtime repair
Use a clean local workspace, not repository import. Owner task: "Create an HTML, CSS and JS demo with a deliberate undefined-variable error in the JS. Run preview_run for these files, inspect actual runtime diagnostics, fix the source and run again using the same scope/job ID. Stop at three attempts, no GitHub writes." Confirm specific preview scope. Require first runtime_error and then observed on changed fingerprint; inspect visible manual Preview and exercise a button yourself. Server stores only hashes/counts; capture job ID, attempts, outcomes. This is bounded browser observation, not exhaustive functional verification. Only run synthetic non-sensitive source.

## Negative gates
- Denied/rejected approval must not create Git objects or push. Read-only/subscription credentials cannot access batch staging or preview-run owner endpoints. Wrong SHA, duplicate path, immutable review amendment and missing review version must be rejected. Paid API must remain denied.
- CI failure must block draft PR; a repair must have a new approval. App closure pauses local runtime. No assumption of server-side autonomous execution.
- Preview iframe is not a general hostile-code sandbox; CSP does not fully prevent self-navigation or main-thread denial of service. Do not run untrusted code or secrets.

## Acceptance evidence
Record exact SHA, owner action, operation/job IDs and numeric run results only. No secret, raw logs, private source or personal data. Final gates A/B require live NVIDIA + real production backend; existing CI uses browser and mocked checkpoint transport, not an AI-driven end-to-end run. BC-R19 approval is separate for each critical change. Do not mark package complete until these gates are satisfied.
