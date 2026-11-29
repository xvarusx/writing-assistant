# Architecture & Implementation Plan

## 1. Environment Baseline (Verified)

| Component | Observed Value |
|---|---|
| OS | Arch Linux / Omarchy |
| CPU / RAM | 15 GiB RAM (+ 15 GiB swap) |
| GPU | NVIDIA GeForce GTX 1650 (4096 MiB VRAM) |
| Node.js / pnpm | Node `v22.23.3`, pnpm `12.11.2` |
| Browser | Chromium `155.0.8059.84`, Brave (`/usr/bin/brave`) |
| Ollama | `0.40.16` running on `http://127.0.0.1:11434` |
| Local Models | `qwen3:4b` (Q4_K_M, 2.5 GB), `writing-assistant:latest` (parent `qwen3:4b`), `qwen2.5-coder:1.5b-base` |

---

## 2. Architecture Overview

The extension uses a strict layered architecture with clear boundaries so that UI, browser DOM handling, and AI inference remain decoupled:

1. **Shared Contracts (`src/shared/`)**
   - Pure TypeScript types, default configuration (`127.0.0.1:11434`, `qwen3:4b`, `4096` context, `1500ms` debounce, `20` min chars), typed runtime messages, and structured error codes.
   - Zero DOM or `chrome.*` runtime coupling in `types.ts`, `default.ts`, and `errors.ts`.

2. **Prompt Layer (`src/prompts/`)**
   - Stateless prompt builders and response schemas (`correction.ts`, later `translation.ts` and `rewriting.ts`).
   - Enforces strict rules (preserve original language, meaning, formatting; no invented facts).

3. **Ollama Client (`src/background/ollama-client.ts`)**
   - Pure HTTP client using `fetch` + `AbortSignal` against `http://127.0.0.1:11434`.
   - Implements `/api/tags` (connection/model check) and `/api/chat` (proofreading/inference).
   - Disables unnecessary reasoning (`think: false` for Qwen3) and requests structured JSON output (`format` schema) to keep latency low on 4 GB VRAM.
   - Validates and normalizes responses, rejecting malformed JSON, empty outputs, or model refusal/meta-chatter.
   - Completely independent of `chrome.*` APIs and DOM APIs so it can be unit-tested in Node/Vitest.

4. **Background Service Worker (`src/background/service-worker.ts`)**
   - Stateless MV3 orchestrator: validates incoming `chrome.runtime` messages, loads preferences from `chrome.storage.local` when needed, routes requests to `OllamaClient`, tracks in-flight `AbortController`s by `requestId` (and tab/field key) to cancel superseded requests, and returns structured responses.

5. **Content Script & Adapters (`src/content/`)** *(Milestones 2–4, 8)*
   - `field-detector.ts`: discovers `input[type=text|search]`, `textarea`, and basic `contenteditable` elements, excluding password/hidden/disabled/readonly/URL/code-editor/excluded fields.
   - `input-observer.ts`: `MutationObserver` + debounced input tracking (`1500ms` default, `20` char minimum).
   - `correction-engine.ts`: UI-independent engine managing request IDs, text snapshots, race-condition validation, caret/selection preservation (`cursor-manager.ts`), and undo stacks.
   - `suggestion-ui.ts`: lightweight Shadow DOM popover/pill near the active field, never stealing focus.
   - `adapters/`: website-specific adapters (Gmail, LinkedIn, Outlook Web, Notion, Google Docs) kept isolated from generic input detection.

6. **Extension UI (`src/popup/`, `src/options/`)** *(Stubbed in Milestone 1, full React + shadcn/ui in Milestone 5)*
   - Popup for status, quick toggle, mode, and quick actions.
   - Options page for language, debounce, thresholds, exclusions, endpoint, model, and keep-alive settings.

---

## 3. Technical Risks & Mitigations

### 3.1 Manifest V3 Service Worker Lifecycle
- **Risk**: Chrome terminates idle MV3 service workers after ~30 seconds of inactivity, wiping in-memory state (settings cache, active request maps, undo history).
- **Mitigation**:
  - Persist all user preferences in `chrome.storage.local`; never keep critical settings solely in memory.
  - Keep `requestId` + text-snapshot validation and undo history in the content script (tied to the live DOM field), while the service worker only tracks transient in-flight `AbortController`s for cancellation.
  - Design message handlers to reconstruct `OllamaClient` config on wake-up.

### 3.2 Localhost Permissions & Ollama CORS (`403 Forbidden`)
- **Risk**: Verified directly against Ollama `0.40.16` on this machine: sending `POST http://127.0.0.1:11434/api/chat` with `Origin: chrome-extension://<id>` returns **`HTTP 403 Forbidden`** because Ollama's default origin allowlist only permits `http://localhost:*`, `http://127.0.0.1:*`, and `http://0.0.0.0:*`.
- **Mitigation**:
  - Declare `"host_permissions": ["http://127.0.0.1:11434/*", "http://localhost:11434/*"]` in `manifest.json`.
  - Detect HTTP `403` in `OllamaClient` and raise a typed `OllamaError` (`ORIGIN_FORBIDDEN`) with clear instructions to configure `OLLAMA_ORIGINS="chrome-extension://*"` in the Ollama systemd unit/environment.
  - Never expose Ollama to `0.0.0.0` or external networks; keep `OLLAMA_ORIGINS` scoped to `chrome-extension://*` rather than `*` where possible.

### 3.3 4 GB VRAM Hardware Constraints (GTX 1650)
- **Risk**: `qwen3:4b` (Q4_K_M) occupies ~2.5 GB weights plus KV cache; loading a second 4B model (e.g., `translategemma:4b`) simultaneously or allowing Qwen3 thinking tokens would cause VRAM thrashing, OOM, or multi-second stalls.
- **Mitigation**:
  - Set `think: false` on correction requests (verified with Ollama `0.40.16` / `qwen3:4b`: cuts output tokens to ~27 tokens and generation time to ~1.8s once loaded).
  - Cap `num_ctx: 4096` and `num_predict` appropriately for field length.
  - Serialize inference requests (1 active request at a time, aborting superseded requests) and avoid concurrent model loading.
  - Configure `keep_alive` appropriately so the active model stays resident during typing sessions.

### 3.4 Race Conditions While Typing
- **Risk**: Slow local inference (~1.5–4s) means the user can continue typing before a response arrives, causing stale responses to overwrite newer text or shift the cursor.
- **Mitigation**:
  - Attach a monotonically increasing `requestId` and exact `originalText` snapshot to every correction request.
  - Abort superseded in-flight requests via `AbortController`.
  - Before applying any correction (both in Suggestion and Automatic modes), re-verify `currentFieldValue === requestSnapshot` and check that the field is still active/editable.
  - Guard against infinite correction loops by tracking last-corrected text/state.

### 3.5 Rich-Text Editor Compatibility
- **Risk**: Gmail, Google Docs, Notion, and LinkedIn use custom editors (ProseMirror, Lexical, Canvas/custom DOM) where setting `innerText` or `textContent` breaks internal editor state, formatting, or undo stacks.
- **Mitigation**:
  - Keep generic input detection (`input`, `textarea`, basic `contenteditable`) strictly separate from site adapters.
  - Isolate site-specific extraction, replacement, selection, and undo behind an adapter interface in Milestone 8.

---

## 4. Proposed Project Structure

```text
writing-assistant/
├── docs/
│   └── architecture.md
├── public/
├── popup.html
├── options.html
├── manifest.json                 # Source MV3 manifest (copied to dist/manifest.json)
├── src/
│   ├── shared/
│   │   ├── types.ts
│   │   ├── default.ts
│   │   ├── errors.ts
│   │   ├── messages.ts
│   │   └── storage.ts
│   ├── prompts/
│   │   ├── correction.ts
│   │   ├── translation.ts
│   │   └── rewriting.ts
│   ├── background/
│   │   ├── ollama-client.ts
│   │   └── service-worker.ts
│   ├── content/
│   │   ├── content.ts
│   │   ├── field-detector.ts
│   │   ├── input-observer.ts
│   │   ├── correction-engine.ts
│   │   ├── cursor-manager.ts
│   │   └── suggestion-ui.ts
│   ├── popup/
│   │   ├── main.ts
│   │   └── components/
│   └── options/
│       └── main.ts
├── tests/
│   ├── unit/
│   └── integration/
├── package.json
├── tsconfig.json
├── vite.config.ts
├── vite.content.config.ts        # Self-contained IIFE bundle for MV3 content script
├── eslint.config.js
└── .prettierrc
```

---

## 5. Milestone-Based Implementation Plan

| Milestone | Scope | Key Acceptance Gate |
|---|---|---|
| **M1 — Project Foundation & Ollama Integration** | Vite MV3 build, TS strict mode, ESLint/Prettier, manifest, `OllamaClient`, connection check, correction prompt, JSON response validation, error handling, unit + live Ollama tests | `/api/tags` & `/api/chat` work with `qwen3:4b`, EN/FR corrections verified, invalid responses & failures handled safely, all tests pass |
| **M2 — Input Detection & Observation** | Generic detector for text/search inputs, textareas, basic contenteditable; `MutationObserver`; exclusions; 1500ms debounce; 20-char min | Fields detected dynamically, exclusions never fire requests |
| **M3 — Automatic Correction Engine** | `CorrectionEngine` with `requestId` + text snapshots, cancellation, cursor/selection preservation, undo, suggestion & auto modes | Zero stale overwrites, cursor preserved, undo works, no loops |
| **M4 — Inline Suggestion Interface** | Lightweight Shadow DOM UI near active field, accept/reject/undo, loading/error states, keyboard accessible, zero focus steal | Non-intrusive UI works across light/dark sites |
| **M5 — Popup & Settings** | React + TypeScript + shadcn/ui popup & options pages backed by `chrome.storage.local` | All preferences persist and control runtime behavior |
| **M6 — Translation** | Manual EN → FR selected-text translation with optional `translategemma:4b`, copy/replace, shortcut | Separate from auto-correction; failures handled cleanly |
| **M7 — Email Generation & Rewriting** | Structured email composer & tone rewriting tools (manual trigger only, no invented facts) | Generates subject/body & rewrites preserving intent |
| **M8 — Website Compatibility** | Dedicated adapters for Gmail, LinkedIn, Outlook Web, Notion, Google Docs | Adapters isolated from generic inputs & tested |
| **M9 — Testing & Performance Optimization** | Comprehensive Vitest + Playwright browser suite; single-model VRAM optimization & latency/RAM/VRAM benchmarks | All browser tests pass; measured benchmarks on GTX 1650 |
| **M10 — Documentation & Release** | Full docs (`README`, `ARCHITECTURE`, `DEVELOPMENT`, `INSTALLATION`, `TESTING`, `USER_GUIDE`) & unpacked production build | Ready-to-load `dist/` extension & complete docs |
