# NVIDIA live connection incident — 2026-12-08

Production release 614b0ae2a15c522142c70c94424bea0b182330a2 was verified by delivery run 48082276523. NVIDIA smoke run 48082276025 failed twice at the first inference HTTP check after six successful preflight checks. The actual upstream status was not retained, so the root cause is not established. A configured secret is not a validated credential.

This candidate aligns tool-enabled chat template options with NVIDIA documentation, sets explicit Accept, uses manual redirects (never follows them), and adds strictly allowlisted numeric/status diagnostics to the existing protected smoke. No paid AI enablement and no fallback.

Rollback plan run 48082276301 initially failed before activation; after delivery both workers reported no previous-good main rollback candidate. Do not waive that safety check or label a version previous-good without evidence. A separately authorized recovery plan must restore verified version history before rollback rehearsal.

References: https://docs.api.nvidia.com/nim/reference/nvidia-nemotron-3-ultra-550b-a55b
