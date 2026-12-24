# Principles

How to choose when a change to hono-webhook-verify could go two ways. Read it before you add an
option, an export or a dependency, or answer a feature request. The code and the README decide the
details, and win where they disagree with this page.

## Who it is for

**An app developer who receives webhooks and does not want to learn how each sender signs them.**
They copy the quick start to Workers, Deno, Bun or Node.js, set a secret and upgrade without reading
much. What they did not read must not hurt them.

The next reader is whoever finds out why a real delivery was rejected.

## What we choose first

When two of these pull apart, the earlier one wins.

1. **A forged request never reaches the handler.** If the signature cannot be checked, the request
   stops there. There is no option to let it through.
2. **The sender's own documents, not our guess.** Headers, encodings and the signed text are exactly
   what the sender describes. A real delivery that we reject is a bug too.
3. **Fail at startup.** An empty secret or a wrong option throws when the provider or the middleware
   is created, not on the first delivery.
4. **An upgrade is boring.** New behavior is opt-in and the default response stays the same. When
   that is not possible, it is a breaking change, and its changeset says what to change.
5. **Small, and runs anywhere Hono runs.** Web Crypto only, and `hono` is the only required peer.
   Every option and export is something to keep working for years.

## Before you add an option or an export

Stop at the first answer that works.

1. **A recipe.** If `defineProvider()`, `onError` or the exported crypto helpers do it in a few
   lines, write it in `docs/guide.md`.
2. **A provider.** A sender that many people use is welcome as a built-in one. `CONTRIBUTING.md`
   lists the tests it needs. Test that an empty secret throws, too.
3. **An option,** when no recipe can do it. Put it on the provider unless every sender has it.
4. **A new export,** when several people ask for the same thing.

When a recipe answers someone else's request, show it in the issue and invite a docs pull request.

## What we do not build

| Not this                                 | Because                                                                                                         |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| A sender's SDK as a dependency           | One HMAC does not need it, and it may not run on every runtime                                                  |
| A way to skip the check during an outage | Anyone could forge webhooks until it ends. A custom provider that fetches its keys can cache the last good ones |
| A store for deliveries already seen      | `webhookId` hands the ID to a middleware that has one, such as hono-idempotency                                 |
| Our own error format                     | Every error is an RFC 9457 problem                                                                              |

## Checking a signature

- Decode it to bytes. Compare an HMAC with `timingSafeEqual()`, never `===`, and check a public-key
  signature with `crypto.subtle.verify()`.
- Limit the body before reading all of it, and keep the work before the signature check small.
- When you add a provider, refuse an old timestamp by default if the sender signs one. If it signs
  none, or does not sign the delivery ID, say so in the guide.
- An error should name the reason: the signature is missing, wrong or too old. It never shows the
  expected one.

## When something is wrong

- **Look for the same mistake in every provider,** not only the one it was reported in.
- A security problem goes through the private report in `SECURITY.md`. Say nothing in a public
  issue, pull request or commit before the fix is released.

## Words

- The README is for someone who has not decided yet: the problem, a quick start that runs, the
  options. Everything longer goes in the guide.
- Issues, reviews and pull requests are in English, and short.
