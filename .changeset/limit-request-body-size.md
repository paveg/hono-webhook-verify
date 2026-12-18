---
"hono-webhook-verify": patch
---

Cap the webhook request body size. The middleware reads the whole body before it verifies the signature, so an unauthenticated request with a large or endless body could drive the server out of memory. It now rejects a body over `maxRequestBodySize` (default 4 MiB) with 413: a declared `Content-Length` over the limit is refused before any byte is read, and a chunked body with no `Content-Length` is metered as it streams in. Pass `Infinity` to disable.
