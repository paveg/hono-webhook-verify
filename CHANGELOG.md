# hono-webhook-verify

## 0.6.6

### Patch Changes

- [`c270301`](https://github.com/paveg/hono-webhook-verify/commit/c2703014c7294acdd050e3bf6e2b6459e7773193) Thanks [@paveg](https://github.com/paveg)! - No breaking changes. Security fix: the `stripe` provider parses `Stripe-Signature` in linear time. A long header of repeated keys used to cost seconds of CPU before the signature was checked.

## 0.6.5

### Patch Changes

- [`2c8e4b4`](https://github.com/paveg/hono-webhook-verify/commit/2c8e4b45c46db211bf0baa25e3af345724bef78c) Thanks [@paveg](https://github.com/paveg)! - Security fixes:
  
  - `twilio` refuses a body with more than 1000 parameters before parsing and sorting it. An unsigned 4 MiB form body with ~700k keys blocked the event loop for about a second and could exhaust a small heap.
  - The body is decoded as strict UTF-8 that keeps a leading BOM, and a body that is not valid UTF-8 gets 400 `body-read-failed`. Signatures were checked over lossily decoded text, so a BOM or invalid bytes could be added to a signed body without breaking its signature.
  - `timingSafeEqual` throws a TypeError on anything that is not an ArrayBuffer or ArrayBuffer view, and compares the bytes a view covers. Strings and DataViews used to compare as empty and return true.
  - `stripe`, `slack`, `standardWebhooks` and `discord` throw when `tolerance` is not a non-negative number. `NaN` (for example from an unset environment variable) silently turned off the timestamp check.
  - `stripe` parses `Stripe-Signature` into a Map, so keys such as `__proto__` give 401 instead of an unhandled 500.

## 0.6.4

### Patch Changes

- [`153e184`](https://github.com/paveg/hono-webhook-verify/commit/153e184668aaac5d12b9afaad8d06263928d99f7) Thanks [@salemalem](https://github.com/salemalem)! - Cap the webhook request body size. The middleware reads the whole body before it verifies the signature, so an unauthenticated request with a large or endless body could drive the server out of memory. It now rejects a body over `maxRequestBodySize` (default 4 MiB) with 413: a declared `Content-Length` over the limit is refused before any byte is read, and a chunked body with no `Content-Length` is metered as it streams in. Pass `Infinity` to disable.

## 0.6.3

### Patch Changes

- [#209](https://github.com/paveg/hono-webhook-verify/pull/209) [`e1302ef`](https://github.com/paveg/hono-webhook-verify/commit/e1302ef51bf5487ce43571959c5e3b79ed52b611) Thanks [@paveg](https://github.com/paveg)! - No breaking changes. The package no longer ships `.js.map` / `.cjs.map` source maps, matching hono-problem-details. The install shrinks from 220.5 kB to 92.7 kB unpacked, 32.6 kB to 19.5 kB packed. The JavaScript that apps bundle is byte-for-byte the same apart from the removed `//# sourceMappingURL` comments.

## 0.6.2

### Patch Changes

- [#206](https://github.com/paveg/hono-webhook-verify/pull/206) [`0d19ac8`](https://github.com/paveg/hono-webhook-verify/commit/0d19ac881fc60b7e2b3b0c72d3891402a4732678) Thanks [@paveg](https://github.com/paveg)! - No breaking changes. Hono 5.0.0 is supported: the existing peer range `hono >=4.13.7` already admits it, and CI now tests against `hono@^5` instead of the 5.0.0 release candidate.

## 0.6.1

### Patch Changes

- [#202](https://github.com/paveg/hono-webhook-verify/pull/202) [`3a23013`](https://github.com/paveg/hono-webhook-verify/commit/3a23013ff4608e3b00f0d7afbfe5a7dce4dc714f) Thanks [@paveg](https://github.com/paveg)! - twilio: sort the values of a repeated parameter and drop repeats before signing, as twilio-node does. Requests with a repeated parameter whose values were not already in sorted order failed verification.

## 0.6.0

### Minor Changes

- [#198](https://github.com/paveg/hono-webhook-verify/pull/198) [`2b6fb4d`](https://github.com/paveg/hono-webhook-verify/commit/2b6fb4d15af5225ec820bf3f2c445dc30904a8fe) Thanks [@paveg](https://github.com/paveg)! - No breaking changes. Add a `webhookId` context variable with the sender's ID for the delivery, so handlers can deduplicate retries: Stripe's event `id`, GitHub's `X-GitHub-Delivery`, Slack's `event_id`, Shopify's `X-Shopify-Webhook-Id`, and the Standard Webhooks `webhook-id` header. Twilio, LINE and Discord do not set it, and a value the app set earlier is left as it was when the provider finds no ID. Providers gain an optional `getId` method (also accepted by `defineProvider`), and the `WebhookIdContext` type is exported.

## 0.5.2

### Patch Changes

- [#194](https://github.com/paveg/hono-webhook-verify/pull/194) [`bc27730`](https://github.com/paveg/hono-webhook-verify/commit/bc2773007a8c2c3686657358e9f97e07bdd5dc45) Thanks [@paveg](https://github.com/paveg)! - No breaking changes. Build tooling moves to tsup 9, so the published `.js` and `.cjs` files are byte-identical to the previous release and only the type declarations are reshaped: type-only exports are emitted as `export type { … }`, and subpath declarations import shared types from `../index`. The exported names and types are unchanged, and `attw` reports no resolution problems. Releases are tagged on GitHub again (changesets/action v2).

## 0.5.1

### Patch Changes

- [#173](https://github.com/paveg/hono-webhook-verify/pull/173) [`c7984ce`](https://github.com/paveg/hono-webhook-verify/commit/c7984ce4ec462487f32133d98933b994bcca05cd) Thanks [@paveg](https://github.com/paveg)! - Raise the `hono` peerDependency and devDependency floor to `>=4.13.7` / `^4.13.7`. Versions between 4.12.34 and 4.13.6 are affected by four moderate-severity advisories fixed upstream in 4.13.5 and 4.13.7: a query-parser fragment-handling differential (GHSA-crvj-82cr-hjcx), an incomplete `toSSG()` path-traversal fix (GHSA-gqvv-2mrq-wpjv), unbounded dot-notation expansion in `parseBody()` (GHSA-g6gw-c38x-mqfc), and an XSS in `hono/jsx` `Suspense`/`ErrorBoundary`/`Context.Provider` (GHSA-hxh3-vqpv-xpqv). Consumers should upgrade their `hono` dependency to `>=4.13.7`.

## 0.5.0

### Minor Changes

- [#164](https://github.com/paveg/hono-webhook-verify/pull/164) [`089f8c5`](https://github.com/paveg/hono-webhook-verify/commit/089f8c529ed951b3cc66517d5ec33aa177980eff) Thanks [@paveg](https://github.com/paveg)! - Add `signStandardWebhook()` to `hono-webhook-verify/providers/standard-webhooks`, mirroring `standardWebhooks()`'s verification logic to produce the `webhook-id` / `webhook-timestamp` / `webhook-signature` headers a sender needs. Accepts `secret` or a `secrets` array — the latter emits one space-separated `v1,` signature per secret for key rotation, matching the format the verifier already accepts.

  `standardWebhooks()` now throws `"standard-webhooks: secret must not be empty"` at construction time for an empty (or `whsec_`-only) secret, matching the other providers, instead of failing later inside Web Crypto key import.

## 0.4.1

### Patch Changes

- [#153](https://github.com/paveg/hono-webhook-verify/pull/153) [`2fe7fda`](https://github.com/paveg/hono-webhook-verify/commit/2fe7fda618892b80d1610c234ae8c2c2c11e0ff2) Thanks [@paveg](https://github.com/paveg)! - Internal cleanup from the Biome 2 migration: removed unused test imports, reordered module exports, and excluded local editor state from lint. No behavioral change, but bundle module ordering in `dist` differs from the previous release.

## 0.4.0

### Minor Changes

- [#117](https://github.com/paveg/hono-webhook-verify/pull/117) [`30c85f6`](https://github.com/paveg/hono-webhook-verify/commit/30c85f636f9eab547d30a2a0f1ea90293fe6af76) Thanks [@paveg](https://github.com/paveg)! - Drop Node.js 20 support (reached EOL on 2026-04-30). The minimum supported runtime is now Node.js 22. CI matrix updated to `[22, 24]`.

  If you still need Node.js 20, pin to `hono-webhook-verify@0.3.x`.

## 0.3.8

### Patch Changes

- [#115](https://github.com/paveg/hono-webhook-verify/pull/115) [`40138b9`](https://github.com/paveg/hono-webhook-verify/commit/40138b99a2a752b06ef04db6b21ee1bcef68de66) Thanks [@paveg](https://github.com/paveg)! - Refresh `postcss` (transitive dev dependency via `tsup`) from 8.5.6 to 8.5.13 to resolve Dependabot alert GHSA-qx2v-qp2m-jg93 / CVE-2026-41305 (XSS via unescaped `</style>` in CSS stringify output). No runtime or API changes — `postcss` is only used at build time and is not part of the published package.

## 0.3.7

### Patch Changes

- [#112](https://github.com/paveg/hono-webhook-verify/pull/112) [`8f61255`](https://github.com/paveg/hono-webhook-verify/commit/8f61255c7b7e5213f407a71d4d7cb93f1182913c) Thanks [@paveg](https://github.com/paveg)! - Documentation and metadata refresh:

  - Document the `WebhookVerifyError` constructor helpers (`missingSignature`, `invalidSignature`, `timestampExpired`, `bodyReadFailed`) in the README's Error Handling section. These are public exports for users wrapping the middleware or building higher-level handlers.
  - Add a `funding` field to `package.json` so npm and GitHub display the project's sponsor link.

  No runtime or API changes — all exports and behavior are unchanged.

## 0.3.6

### Patch Changes

- [#107](https://github.com/paveg/hono-webhook-verify/pull/107) [`060c0f7`](https://github.com/paveg/hono-webhook-verify/commit/060c0f7feb2f7e89e257351addf101919e9005b3) Thanks [@paveg](https://github.com/paveg)! - Refresh dev dependency lockfile to resolve Dependabot security alerts in `vite`, `picomatch`, and `minimatch`. No runtime or API changes — all affected packages are transitive dev dependencies.

## 0.3.5

### Patch Changes

- [#102](https://github.com/paveg/hono-webhook-verify/pull/102) [`562479f`](https://github.com/paveg/hono-webhook-verify/commit/562479fc0f8f42da36825e2b314efa33b6b3b2ae) Thanks [@paveg](https://github.com/paveg)! - Add `typesVersions` field to support subpath imports with `moduleResolution: "node"`

## 0.3.4

### Patch Changes

- [#97](https://github.com/paveg/hono-webhook-verify/pull/97) [`92555f5`](https://github.com/paveg/hono-webhook-verify/commit/92555f5145068bd2ff28e83dbf97979f96654848) Thanks [@paveg](https://github.com/paveg)! - Refactor: extract shared timestamp validation, replace magic numbers with named constants, add boundary value tests

## 0.3.3

### Patch Changes

- [#95](https://github.com/paveg/hono-webhook-verify/pull/95) [`18f0fa1`](https://github.com/paveg/hono-webhook-verify/commit/18f0fa105631826aabbb79fdc2fc1ec6880a77fb) Thanks [@paveg](https://github.com/paveg)! - ### Bug Fixes

  - Add `charset=utf-8` to fallback error response Content-Type for RFC 9457 consistency
  - Update `hono-problem-details` devDependency to 0.1.4 (status validation, safe serialization fixes)

## 0.3.2

### Patch Changes

- [#92](https://github.com/paveg/hono-webhook-verify/pull/92) [`8ae2939`](https://github.com/paveg/hono-webhook-verify/commit/8ae2939425a0309cf17abf1534a8bae09e8fbc2d) Thanks [@paveg](https://github.com/paveg)! - Add type-safe error mapping with VerifyFailureReason, await errorResponse, Slack empty hex edge case test

## 0.3.1

### Patch Changes

- [#87](https://github.com/paveg/hono-webhook-verify/pull/87) [`397f7a1`](https://github.com/paveg/hono-webhook-verify/commit/397f7a1192380e4fae197be8280709f75ebca2ba) Thanks [@paveg](https://github.com/paveg)! - Security hardening: fix fromHex non-ASCII bounds check, require Slack v0= prefix, limit Standard Webhooks signature count, add Discord timestamp tolerance

## 0.3.0

### Minor Changes

- [#76](https://github.com/paveg/hono-webhook-verify/pull/76) [`fb411df`](https://github.com/paveg/hono-webhook-verify/commit/fb411dfde27274ecb7908b170c2c7b55169b2457) Thanks [@paveg](https://github.com/paveg)! - Add hono-problem-details as optional peerDependency with runtime fallback

  - Declare `hono-problem-details` as optional peerDependency
  - When installed: error responses use `problemDetails().getResponse()` from hono-problem-details
  - When not installed: falls back to self-contained `new Response` implementation
  - Fix Content-Type: default error responses now return `application/problem+json` (was `application/json`)
  - Detection is lazy (first error path only) — no overhead on happy path
  - `onError` callback signature unchanged (backward-compatible)

## 0.2.0

### Minor Changes

- [#73](https://github.com/paveg/hono-webhook-verify/pull/73) [`7175859`](https://github.com/paveg/hono-webhook-verify/commit/71758597f15fc5196a361d0d16f537a46071fa3d) Thanks [@paveg](https://github.com/paveg)! - Export crypto utilities and error constructors, fix Discord provider race condition

  ### New Features

  - Export crypto utilities (`hmac`, `toHex`, `fromHex`, `toBase64`, `fromBase64`, `timingSafeEqual`) for custom provider implementations
  - Export error constructors (`missingSignature`, `invalidSignature`, `timestampExpired`, `bodyReadFailed`) for consistent custom error handling

  ### Bug Fixes

  - Fix Discord provider `cachedKey` race condition under concurrent requests (cache Promise instead of resolved value)
  - Validate Discord Ed25519 public key length (32 bytes) at construction time

  ### Performance

  - Optimize `toHex` with pre-computed 256-entry lookup table

## 0.1.1

### Patch Changes

- Refactor Twilio provider to eliminate unreachable branch, achieve 100% test coverage

## 0.1.0

### Minor Changes

- Initial release with webhook signature verification middleware for Hono. Supports Stripe, GitHub, Slack, Shopify, Twilio, LINE, Discord, Standard Webhooks providers and auto-detection.
