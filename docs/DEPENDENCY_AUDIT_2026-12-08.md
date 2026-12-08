# Dependency audit — 2026-12-08

Source: [read-only candidate run](https://github.com/enkhbat194/best-code-ide/actions/runs/48098688795), commit f4920d74ed0e893d516b0fe0342e3bbd1ed0ee0c. Candidate lockfiles reconstructed from complete CI logs and SHA-256 verified. Non-force audit fix: 23 to 12 affected package records (not unique CVEs). Backend 8 remain; frontend 15 to 4, all frontend high/critical removed. Candidate passed 225 backend tests, frontend lint/build and 8 browser checks. See JSON evidence for installed versions, advisory ranges and GHSA links. CVE identifiers not supplied by registry are not inferred.

| Scope | Package | Severity | Installed before | Candidate | Result |
|---|---|---|---|---|---|
| backend | @fastify/busboy | high | 2.1.1 | 2.1.1 | remaining |
| backend | esbuild | moderate | 0.17.19 | 0.17.19 | remaining |
| backend | miniflare | high | 3.20250718.3 | 3.20250718.3 | remaining |
| backend | sharp | high | 0.33.5 | 0.33.5 | remaining |
| backend | undici | high | 5.29.0 | 5.29.0 | remaining |
| backend | wrangler | high | 3.114.17 | 3.114.17 | remaining |
| backend | ws | high | 8.18.0 | 8.18.0 | remaining |
| backend | zod | high | 3.22.3 | 3.22.3 | remaining |
| frontend | baseline-browser-mapping | moderate | 2.10.43 | 2.11.43 | fixed |
| frontend | brace-expansion | high | 5.0.7, 2.1.2 | 5.1.4, 2.1.8 | fixed |
| frontend | browserslist | high | 4.28.6 | 4.29.6 | fixed |
| frontend | cross-spawn | critical | 7.0.6 | 7.1.2 | fixed |
| frontend | fast-uri | high | 3.1.3 | 3.1.9 | fixed |
| frontend | glob | moderate | 11.1.0 | 11.1.0 | remaining |
| frontend | minimatch | moderate | 10.2.5 | 10.2.6 | remaining |
| frontend | nanoid | high | 3.3.16 | 3.3.20 | fixed |
| frontend | postcss | moderate | 8.5.19 | 8.5.34 | fixed |
| frontend | serialize-javascript | low | 7.0.7 | 7.1.5 | fixed |
| frontend | source-map-js | high | 1.2.1 | 1.3.0 | fixed |
| frontend | terser | moderate | 5.49.0 | 5.51.4 | fixed |
| frontend | vite | high | 8.1.5 | 8.4.2 | fixed |
| frontend | vite-plugin-pwa | moderate | 1.3.0 | 1.3.0 | remaining |
| frontend | workbox-build | moderate | 7.4.1 | 7.4.1 | remaining |

Backend entries are development-only (Wrangler toolchain), still relevant to developer/CI/deployment security. Frontend remaining entries belong to PWA build chain (glob/minimatch/workbox-build/vite-plugin-pwa); npm production classification does not prove they execute on the device. Do not downgrade PWA or force overrides without compatibility evidence. Next candidate explicitly tests Wrangler 4 and PWA dependency resolution. BC-R19 remains active. No paid API or production changes.

## Wrangler and CVE follow-up

- 63 distinct direct GHSA advisories verified via public OSV; 62 have CVE aliases, one has none. Indirect/meta package entries inherit their dependency advisories. Full map is in the JSON report.
- Wrangler 4.171.1 and its required workers-types 5.20261207.1 resolve all eight backend package records. Candidate passed 225/225 backend tests and typecheck. Original dry-run invoked from the wrong working directory; rerun with explicit configuration is required before acceptance. Exact manifest and lock SHA-256 verified and staged in this PR.
- Remaining frontend four Moderate records: glob 11.1.0, minimatch 10.2.6, workbox-build 7.4.1, vite-plugin-pwa 1.3.0. Direct advisory CVEs: CVE-2026-118773, CVE-2026-144291, CVE-2026-118764, CVE-2026-140006. Audit recommends downgrading the PWA plugin; no forced downgrade or unsupported transitive major override is applied. These are build-time dependencies but remain in the npm production dependency graph; not a demonstrated browser runtime exploit. Review when a compatible upstream fix is available.
- Manual frontend deploy previously downloaded Wrangler 3.99.0 outside either lock. Use the tested backend lock's local binary for both workers; preserve main-only deploy gate and credentials. No real deployment.
