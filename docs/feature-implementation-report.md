# Implementation Report: Features 004–007

**Date**: 2026-12-03  
**Scope**: `004-excluded-domains`, `005-personal-dictionary`, `006-independent-models`, `007-performance-settings`  
**Status**: All four features implemented and verified.

## Verification results (actually executed)

| Command | Result |
|---|---|
| `pnpm typecheck` | Pass |
| `pnpm test` | Pass — 29 files, 234 tests |
| `pnpm test:live` | Pass — 2 files, 6 tests against local Ollama (`qwen3:4b`) |
| `pnpm test:e2e` | Pass — 7 tests against the built extension with a mocked Ollama backend |
| `pnpm build` | Pass — background and content bundles produced |
| `pnpm lint` | **Fails: 98 pre-existing errors** in files outside this change set (see “Known limitations”) |

All files created or modified for these four features are lint-clean. The failing
files are pre-existing (`live-spelling/{controller,index,menu,renderer-*,replacement}.ts`,
`shared/spell/{paragraph-cache,tokenizer,word-range}.ts`, and pre-existing spell-message
assertions in `background/service-worker.ts`).

## Feature status

### 004 — Excluded Domains: Completed

- Canonical normalization and matching live in `src/shared/domains.ts`
  (trim/lowercase, URLs, wildcards, ports, paths, IDN, IPv4/IPv6, `localhost`).
- Storage merge sanitizes and deduplicates stored entries in `src/shared/storage.ts`.
- Options UI normalizes on add; existing add/remove UI is unchanged.
- Background independently gates correction, transformation, translation, improvement,
  and email generation using the sender hostname (`DOMAIN_EXCLUDED`, non-retryable).
- Content runtime blocks the icon, assistant panel, rewrite, live spelling, email
  insertion, and suggestion requests; it cancels pending work and dismisses UI when a
  site becomes excluded, and re-enables when the exclusion is removed.
- Popup pre-checks `GET_PAGE_CONTEXT` before email generation and draft insertion.
- Domain changes apply through the existing `chrome.storage.onChanged` path.

Tests: `tests/unit/excluded-domains.test.ts`, `tests/unit/service-worker-domains.test.ts`,
plus the existing e2e scenario `excluded domains disable the assistant`.

### 005 — Personal Dictionary: Completed

- One persisted `personalDictionary` key; background spell service owns it.
- Shared normalization/protection in `src/shared/dictionary.ts`: NFC + lowercase keys,
  display capitalization preserved, whole-token matching, 1–64 characters, must contain
  a Unicode letter, deduplicated, capped at 5,000, corrupt values sanitized.
- Correction protection validates protected-token counts in both background and content.
  Translation and rewrite are exempt. A dropped or rewritten protected token discards the
  whole correction.
- Live spelling uses the real dictionary and stops underlining protected words, including
  capitalization and accent variants.
- Dictionary changes propagate through storage notifications to the engine and live
  spelling without a reload; adding a word clears its underline and triggers a recheck.
- Invalid additions are rejected with `INVALID_WORD`; a full dictionary returns
  `DICTIONARY_FULL`.

Tests: `tests/unit/personal-dictionary.test.ts`, `tests/unit/correction-protection.test.ts`,
`tests/unit/live-spelling-dictionary.test.ts`.

### 006 — Independent Models: Completed

- `TRANSLATE_TEXT` routes to `settings.translationModel`; correction, transformation,
  improvement, and email generation use `settings.model`.
- Message-level `model` overrides still win for both paths.
- Both model values are trimmed; empty or non-string values fall back per field to their
  own defaults. Unknown installed names are preserved.
- Model selection is snapshotted per request; settings changes do not cancel in-flight work.
- Connection checking continues to use the correction model.

Tests: `tests/unit/model-routing.test.ts`, `tests/unit/model-settings.test.ts`.

### 007 — Performance Settings: Completed

- One clamp/round boundary in `mergeExtensionSettings`:
  debounce 0–10,000 ms, minimum length 1–500, context 512–8,192, temperature 0.0–2.0
  (one decimal), timeout 1,000–120,000 ms.
- Non-finite, `null`, boolean, or non-numeric values fall back per field; numeric strings
  are accepted; one invalid field does not reset another.
- Saved values reach the provider client as `temperature`, `num_ctx`, and `timeoutMs`;
  existing client code aborts only the request that exceeds its own timeout.
- Debounce 0 stays asynchronous (`setTimeout(0)`); minimum length gates automatic work
  only, leaving explicit actions available.
- In-flight requests are not aborted when settings change.
- UI ranges and steps match the enforced ranges; layout is unchanged.

Tests: `tests/unit/performance-settings.test.ts` (including provider-config passthrough),
plus existing `input-observer` and `ollama-client` coverage for timing, payload, and timeout.

## Cross-feature review

Recorded in `specs/cross-feature-architecture-review.md`. The shared foundation
(`domains.ts`, `dictionary.ts`, storage sanitization, `DOMAIN_EXCLUDED`) is used by all
features without new permissions, storage keys, providers, or dependencies.

## Convergence

`/speckit.converge` is installed at `.opencode/commands/speckit.converge.md`, but it
requires a `tasks.md` per feature and none were produced by the requested
specify → clarify → plan workflow. The command was therefore **not run**; running it would
stop on the missing prerequisite.

A manual convergence audit was performed against every FR and success criterion in the
four specs. No unmet requirement remains. The audit found and fixed two defects during
final testing:

1. `null` performance values were coerced to `0` and clamped instead of falling back to
   the field default.
2. All-caps dictionary words (for example `OUSSEMA`) were skipped by the tokenizer’s
   code-like exclusion and therefore not protected from correction.

## Status summary

| Item | Status |
|---|---|
| 004 Excluded Domains | Completed |
| 005 Personal Dictionary | Completed |
| 006 Independent Models | Completed |
| 007 Performance Settings | Completed |
| Automated unit/integration/e2e verification | Completed |
| `/speckit.converge` command | Blocked — no `tasks.md`; manual audit completed |
| Unimplemented requirements | None |

## Known limitations

- No manual browser walkthrough of the settings UI was performed. The built extension was
  exercised end-to-end with a deterministic mocked backend (7 tests); real local inference
  was exercised separately (6 tests).
- `pnpm lint` still reports 98 errors in pre-existing files listed above. Fixing them is
  outside this task’s scope and would be an unrelated refactor.
- The live translation test uses the correction model override by design; translation
  routing is covered by unit tests rather than a live `translategemma` model, which is not
  installed on this machine.
