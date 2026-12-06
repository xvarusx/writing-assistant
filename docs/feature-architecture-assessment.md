# Architecture Assessment — Four Settings Features

**Date**: 2026-12-03
**Scope**: Excluded Domains, Personal Dictionary, Independent Correction/Translation Models, Performance Settings
**Repository state**: `pnpm typecheck` passes; `pnpm test` passes (21 files, 185 tests).

## 1. Existing architecture

The extension is a Manifest V3 Chrome extension with four layers:

| Layer | Location | Role |
|---|---|---|
| Shared contracts | `src/shared/` | Types, defaults, message validation, storage merge, errors, spell types |
| Background | `src/background/` | Stateless service worker, message router, Ollama client, WASM spell service |
| Content | `src/content/` | Field detection, debounced observation, correction engine, live spelling, insertion, UI |
| Extension UI | `src/options/`, `src/popup/` | Settings page and toolbar popup |

Runtime flow: settings UI → `UPDATE_SETTINGS` → service worker persists `settings` in `chrome.storage.local` → `chrome.storage.onChanged` updates content scripts. Service worker reads settings from storage for each request, so it survives MV3 termination. Content scripts hold live engine/session state only.

## 2. Existing reusable services

- **Configuration service**: `src/shared/storage.ts` (`loadSettingsFromStorage`, `mergeExtensionSettings`, `getChromeApi`) is the single sanitization boundary. All persisted settings already flow through it.
- **Message protocol**: `src/shared/messages.ts` validates every runtime message. Dictionary messages (`GET_DICTIONARY`, `ADD_DICTIONARY_WORD`, `REMOVE_DICTIONARY_WORD`) already exist and are routed.
- **Domain matching**: `isDomainExcluded()` in `src/content/field-detector.ts` already implements exact-or-subdomain suffix matching. It is used by the correction engine, input observer, icon eligibility, and live spelling.
- **Debounce / minimum length**: `src/content/input-observer.ts` already resets timers per input and applies `debounceMs`/`minTextLength`; `isTextEligible()` owns the length rule.
- **Timeout / AbortController**: `src/background/ollama-client.ts` already applies `timeoutMs` to every request, aborts on timeout or external signal, and cleans listeners; `service-worker.ts` already aborts superseded requests by sender-scoped request key.
- **Provider parameters**: `OllamaClient` already sends `temperature`, `num_ctx`, `num_predict`, `keep_alive`, and `think` for every operation.
- **Model discovery**: `CHECK_CONNECTION` calls Ollama `/api/tags`; the options page already loads the model list.
- **Personal dictionary storage**: `src/background/spell-service.ts` already owns the `personalDictionary` storage key, Hunspell word insertion/removal, and paragraph-cache invalidation.
- **Live spelling**: `src/content/live-spelling/controller.ts` owns underline sessions but currently returns an empty personal dictionary from `getPersonalDictionary()`.

## 3. Existing settings surface (UI already implemented)

`ExtensionSettings` already contains `excludedDomains`, `model`, `translationModel`, `debounceMs`, `minTextLength`, `numCtx`, `temperature`, and `requestTimeoutMs`. Defaults already exist in `src/shared/default.ts`.

The options page already renders:
- Sites tab with excluded-domain add/remove and excluded selectors.
- Dictionary tab backed by `GET_DICTIONARY` / `ADD_DICTIONARY_WORD` / `REMOVE_DICTIONARY_WORD`.
- Model tab with correction-model select, translation-model input, and performance sliders.
- Debounce 0–10,000 ms, minimum length 1–500, context 512–8,192, temperature 0.0–2.0, timeout 1,000–120,000 ms.

The popup already displays excluded-domain count and model discovery.

## 4. Gaps identified

1. **Excluded domains are content-only.** No background handler rejects AI requests for an excluded sender page; translation/improvement/email/insertion are not all gated; an exclusion added while a suggestion panel is open does not dismiss in-flight UI.
2. **Domain entries are not validated or normalized.** The UI lowercases and stores raw input; `isDomainExcluded()` strips a wildcard but does not reject malformed entries.
3. **Dictionary protection is not applied to the correction engine.** Only the WASM spell service filters dictionary words. Live spelling's controller cache is empty. Correction prompts and results can still rewrite a protected word.
4. **Translation routing is wrong.** `TRANSLATE_TEXT` builds the client from `settings.model`, ignoring the existing `translationModel` setting.
5. **Performance values are not range-validated.** `mergeExtensionSettings` accepts any finite number (negative debounce, 0 context, temperature 99). Timeout/temperature/context are otherwise already passed through the provider.
6. **No cross-feature tests** for domain gating, dictionary protection, model routing, or clamped settings.

## 5. Dependency and ownership decisions

- Keep `src/shared/storage.ts` as the single configuration owner. Add pure domain/dictionary helpers under `src/shared/` and call them from the existing merge boundary.
- Move domain normalization into `src/shared/domains.ts`; keep `field-detector.ts` as a re-export so existing callers do not change.
- Make the background service worker enforce exclusion for page-origin AI messages, while content scripts continue to prevent work before it starts.
- Use the existing `personalDictionary` storage key and message protocol. Add a shared dictionary module used by both `spell-service.ts` and the content spelling controller.
- Route translation explicitly from `settings.translationModel`; keep correction/improve/transform/email on `settings.model`.
- Clamp performance settings in `mergeExtensionSettings` to the UI ranges. Apply them per request; do not abort in-flight work when settings change.
- Content remains the source of truth for UI behavior; background enforces privacy/security invariants.

## 6. Implementation order

1. Configuration foundation (`shared/domains.ts`, shared dictionary storage, settings clamping).
2. Excluded domains (background + content + insertion + UI runtime updates).
3. Personal dictionary (shared source of truth, correction protection, live spelling cache).
4. Independent models (translation routing + validation).
5. Performance settings (validation + provider payload verification).

No new Chrome permissions, no new dependencies, and no UI redesign are required.
