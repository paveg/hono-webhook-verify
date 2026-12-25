---
"hono-webhook-verify": patch
---

No breaking changes. Security fix: the `stripe` provider parses `Stripe-Signature` in linear time. A long header of repeated keys used to cost seconds of CPU before the signature was checked.
