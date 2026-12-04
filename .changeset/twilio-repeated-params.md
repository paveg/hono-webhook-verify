---
"hono-webhook-verify": patch
---

twilio: sort the values of a repeated parameter and drop repeats before signing, as twilio-node does. Requests with a repeated parameter whose values were not already in sorted order failed verification.
