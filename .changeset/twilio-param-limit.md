---
"hono-webhook-verify": patch
---

Security fixes:

- `twilio` refuses a body with more than 1000 parameters before parsing and sorting it. An unsigned 4 MiB form body with ~700k keys blocked the event loop for about a second and could exhaust a small heap.
- The body is decoded as strict UTF-8 that keeps a leading BOM, and a body that is not valid UTF-8 gets 400 `body-read-failed`. Signatures were checked over lossily decoded text, so a BOM or invalid bytes could be added to a signed body without breaking its signature.
- `timingSafeEqual` throws a TypeError on anything that is not an ArrayBuffer or ArrayBuffer view, and compares the bytes a view covers. Strings and DataViews used to compare as empty and return true.
- `stripe`, `slack`, `standardWebhooks` and `discord` throw when `tolerance` is not a non-negative number. `NaN` (for example from an unset environment variable) silently turned off the timestamp check.
- `stripe` parses `Stripe-Signature` into a Map, so keys such as `__proto__` give 401 instead of an unhandled 500.
