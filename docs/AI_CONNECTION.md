# AI Connection — Package 01

Status: candidate; CI and live NVIDIA validation required. No production rollout or secret changes in this package.

- Default: NVIDIA Build trial endpoint, model nvidia/nemotron-3-ultra-550b-a55b. Fixed server-side allowlist; no custom endpoint, model override or automatic fallback.
- DeepSeek retained. Paid requests require both Cloudflare ALLOW_PAID_AI=true (owner explicitly enables) and request allow_paid=true. The PWA asks per task; default disabled. No OpenRouter.
- Both text routes share the provider transport. Existing Mission/MCP/approval policies are not changed. The legacy repository agent is not automatically reactivated.
- Existing Worker request/rate limits plus 4096 output tokens per request, browser agent maximum 12 steps. Trial quota is provider-controlled; not a guarantee of unlimited free usage. No paid plan or billing activation.
- Settings > AI хөдөлгүүр selects the provider. The configuration status check is authenticated and makes no inference call. A configured key is not proof of valid live credentials.
- NVIDIA_API_KEY belongs in Cloudflare Worker Secrets, never GitHub, frontend, logs, or chat. Do not grant a model access to credentials. DeepSeek secret can remain stored without enabling paid requests.
- NVIDIA trial API reference: https://build.nvidia.com/nvidia/nemotron-3-ultra-550b-a55b/apireference

## Acceptance gates
1. CI validate + test, including aiProvider.test.mjs.
2. Independent review/owner approval before merge, following BC-R19 and BC-R23.
3. Owner sets NVIDIA_API_KEY in appropriate Worker. Check settings metadata without exposing the secret.
4. Live test: simple chat, streaming, read-only tool call, second turn with tool result, quota/error path without paid fallback, phone PWA smoke.
5. Verify actual main SHA and release integrity. Rollback if smoke fails.

## Final audit hardening
- Legacy repository agent now defaults to disabled; existing approval-gated API remains unchanged.
- One shared SSE parser rejects incomplete streams, missing/duplicate tool identifiers, invalid JSON arguments, provider errors and non-tool terminal reasons before any tool executes. No synthetic execution on malformed input.
- Production smoke runs only on main and only on relevant provider changes (or manual dispatch). It checks active release SHA, owner-only metadata, paid denial, live chat, SSE, and synthetic tool continuation. No GitHub or external tool mutation occurs. Evidence contains only outcomes, never credentials or inference output.
- Independent reviewer or explicit owner waiver remains required before merging (BC-R19). Live iPhone observation is separate from automated smoke.
