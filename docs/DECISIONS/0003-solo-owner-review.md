# ADR-0003 — Solo Owner software release review

Status: accepted by owner instruction, 2026-12-09; candidate until merged.
Supersedes ADR-0002 section on mandatory independent review / waiver only; Master v2.0.0 prior source preserved at 316aa7af306fb71b4f7f86a8eb700985554eea22. New Master v2.0.1.

Owner explicitly requested BC-R19 self-audit, automated tests and final owner approval, no mandatory independent AI review; authorized PR #103 merge and production deploy conditionally on final checks and no unresolved release blockers. This approval covers this PR and necessary bounded release fixes, not subsequent unrelated changes or automatic future merges. Record exact head and test evidence before merging. Other protections including BC-R20 rollback, BC-R28 qualified safety review, PR/CI, no direct main writes, no force push/deletion, secrets and paid-provider restrictions remain.

Risk: self-audit may share blind spots with implementation. Report limitations, verify actual CI outputs, keep optional independent review for difficult issues. No new paid service or human reviewer is required. Do not claim independent review.
