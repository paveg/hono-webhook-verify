---
"hono-webhook-verify": patch
---

No breaking changes. The package no longer ships `.js.map` / `.cjs.map` source maps, matching hono-problem-details. The install shrinks from 220.5 kB to 92.7 kB unpacked, 32.6 kB to 19.5 kB packed. The JavaScript that apps bundle is byte-for-byte the same apart from the removed `//# sourceMappingURL` comments.
