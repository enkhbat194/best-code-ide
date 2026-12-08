# PR #103: Solo Owner Mode release blockers

Ruleset 29033073 reported active by owner (PR + four required checks, no human approval, no bypass, force push/deletion blocked). Repository connector cannot independently read ruleset. BC-R19 v2.0.1 codifies self-audit, automated tests and owner final approval; independent AI audit is optional; not a claim that GitHub enforces them.

Changes: all new approval decisions require exact reviewed updated_at, including legacy single-file operations. Amendment checks current version and state in a Durable Object transaction, monotonic revision time; immutable batch remains immutable. Owner credential is labeled pwa-owner, not a personal identity. Legacy REST flags no longer enable direct GitHub writes; registry/working branch/protected branch checks and approval staging remain. Automated delivery rejects draft:false. Cached clients without review version must refresh before approving. Remaining existing prepared approvals and external-delivery lease races need separate assessment; no production deploy or merge in this commit. Preview observed remains non-authoritative browser observation; no hostile code or runtime E2E claim.

Acceptance: exact head CI + self-audit of changes; owner final approval; authorized merge and production delivery; live NVIDIA E2E using existing protocol.

## Final legacy closure

Legacy REST repository mutations and validation dispatch now return 410 regardless of legacy flags. The optional legacy chat is read-only: mutation schemas and executor cases removed, unknown calls rejected before network. Removed direct atomic commit helper and obsolete frontend legacy dispatch/PR helpers. Canonical approved delivery and read-only repository/validation views retained; shared PR helper rejects non-draft. Regression tests cover old flags, mutation tools and injected chat tool call. Rollback controller tests run in regular CI; actual production rehearsal is not authorized and remains unperformed.
