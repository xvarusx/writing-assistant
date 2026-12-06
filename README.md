# Local Writing Assistant

A privacy-first Chrome extension that provides AI-powered writing assistance using a local inference server. Supports Ollama natively and OpenAI-compatible APIs from vLLM, LM Studio and llama.cpp. No data leaves your machine — all inference runs locally.

## Features

- **Grammar & spelling correction** — Fix typos, grammar, and style issues
- **Rewrite tones** — Make text formal, concise, expand ideas, or continue writing
- **Email drafting** — Generate professional emails from bullet points
- **Webmail integration** — One-click insert into Gmail, Outlook, Proton Mail, Yahoo Mail
- **Works everywhere** — Any `<input>`, `<textarea>`, or `contenteditable` field
- **Privacy-first** — Zero telemetry, zero cloud calls, sensitive fields auto-excluded
- **Native undo** — Ctrl+Z works naturally after corrections
- **Offline-capable** — Runs entirely on your local Ollama server

## Requirements

- Chrome/Chromium 116+
- One supported local inference server: [Ollama](https://ollama.com), [vLLM](https://docs.vllm.ai/), [LM Studio](https://lmstudio.ai/) or [llama.cpp](https://github.com/ggml-org/llama.cpp)

## Installation

### 1. Install a local inference server

The default backend is Ollama. You can also select vLLM, LM Studio or llama.cpp in **Options → Model**. The latter three use an OpenAI-compatible `/v1` API. Default local endpoints are `http://127.0.0.1:8000/v1` (vLLM), `http://127.0.0.1:1234/v1` (LM Studio) and `http://127.0.0.1:8080/v1` (llama.cpp). Enable the server's CORS support for the extension origin when required.

```bash
# Install Ollama (if not already installed)
curl -fsSL https://ollama.com/install.sh | sh

# Pull the default model
ollama pull qwen3:4b
```

### 2. Configure Ollama CORS (Ollama only)

Ollama blocks unknown origins by default. Add the extension's origin:

**Option A: Using systemd (Linux)**
```bash
sudo systemctl edit ollama.service
# Add under [Service]:
# Environment=OLLAMA_ORIGINS="chrome-extension://YOUR_EXTENSION_ID"
sudo systemctl daemon-reload
sudo systemctl restart ollama
```

**Option B: Environment variable (macOS/Windows/Linux)**
```bash
export OLLAMA_ORIGINS="chrome-extension://*"
ollama serve
```

**Option C: Exact extension ID (recommended, works on all Ollama versions)**

Find your extension ID at `chrome://extensions` (enable Developer mode), then:
```bash
export OLLAMA_ORIGINS="chrome-extension://gdljimeldcnmneilkhbaelmcpghdcfll"
ollama serve
```

### 3. Install the Extension

**Development mode:**
```bash
git clone https://github.com/xvarusx/writing-assistant.git
cd writing-assistant
pnpm install
pnpm build
```

Then in Chrome:
1. Open `chrome://extensions`
2. Enable **Developer mode** (top right)
3. Click **Load unpacked** → select the `dist/` folder

**Production:** Install from the [Chrome Web Store](https://chrome.google.com/webstore) (coming soon).

## Usage

1. Click the extension icon → **Status** tab → verify "Connected"
2. Start typing in any text field (email, docs, social media, etc.)
3. After a pause, a ✨ **Fixes** pill appears near the field
4. Click to see the suggestion, then **Accept** or **Ignore**
5. Use **Rewrite ▾** menu for tone transformations
6. Press **Alt+Shift+W** to open the assistant menu anytime

### Email Drafting

1. Click extension → **Write Email** tab
2. Enter bullet-point notes
3. Choose tone (Professional / Friendly / Concise)
4. Click **Generate draft**
5. **Insert into webmail** (Gmail/Outlook) or **Copy**

## Configuration

Open the extension → **Options** (or right-click icon → Options):

| Setting | Description | Default |
|---------|-------------|---------|
| **Enabled** | Master toggle | On |
| **Automatic correction** | Automatically correct spelling and writing while typing | Off |
| **Writing language** | Automatically detect the language being used; supports all configured languages | Automatic |
| **Inference provider** | Ollama, vLLM, LM Studio or llama.cpp | `Ollama` |
| **Server endpoint** | Local server URL; OpenAI-compatible providers use `/v1` | Provider default |
| **Model** | Correction model name | `qwen3:4b` |
| **Debounce delay** | Wait time after typing stops | 1500 ms |
| **Min text length** | Don't correct shorter text | 20 chars |
| **Excluded domains** | Disable on sensitive sites | — |
| **Excluded selectors** | CSS selectors to ignore | — |

## Supported Models

Tested with:
- `qwen3:4b` (default, recommended)
- `qwen2.5-coder:1.5b-base` (faster, lighter)
- `llama3.2:3b`, `mistral:7b`, `gemma2:2b`

Any model exposed by the selected provider's model-list endpoint works. vLLM, LM Studio and llama.cpp must expose the OpenAI-compatible `/v1/models` and `/v1/chat/completions` endpoints.

## Privacy & Security

- **Zero network calls** except to your local Ollama (`127.0.0.1:11434`)
- **Sensitive fields auto-detected**: password, OTP, credit card, API keys, etc.
- **No telemetry, no analytics, no accounts**
- **Content Security Policy** locks down extension privileges
- **Optional host permissions** only for custom Ollama endpoints

## Architecture

```
┌─────────────────┐     chrome.runtime.sendMessage     ┌──────────────────┐
│  Content Script │ ─────────────────────────────────► │ Service Worker   │
│  (field detect, │                                    │ (Ollama client,  │
│   UI, cursor)   │ ◄───────────────────────────────── │  queue, CORS)    │
└─────────────────┘     CorrectionResult               └────────┬─────────┘
                                                               │
                                                               ▼
                                                      ┌──────────────────┐
                                                      │   Local Ollama   │
                                                      │   (llama.cpp)    │
                                                      └──────────────────┘
```

- **Manifest V3** service worker background
- **Shadow DOM** UI (style-isolated, never steals focus)
- **Single inference queue** (FR-005: max 1 concurrent request)
- **Request IDs namespaced** by sender (multi-tab safe)

## Development

```bash
# Install deps
pnpm install

# Type-check
pnpm typecheck

# Lint
pnpm lint

# Unit tests (jsdom)
pnpm test

# Integration tests (requires local Ollama)
pnpm test:live

# Build for production
pnpm build

# Dev server with HMR
pnpm dev
```

### Project Structure

```
src/
├── background/         # Service worker + Ollama client
├── content/            # Content script (field detection, UI, engine)
│   ├── correction-engine.ts
│   ├── cursor-manager.ts
│   ├── field-detector.ts
│   ├── field-text.ts          # Unified text model for contenteditable
│   ├── input-observer.ts
│   ├── suggestion-ui.ts
│   └── content.ts
├── popup/              # Extension popup (status, email drafting)
├── options/            # Options page
├── prompts/            # Ollama prompt templates
├── shared/             # Types, storage, messages, errors
└── utils/
```

## Troubleshooting

| Issue | Fix |
|-------|-----|
| **"Ollama Offline" / CORS 403** | Set `OLLAMA_ORIGINS` (see Installation) |
| **Model not found** | `ollama pull qwen3:4b` or change model in Options |
| **Suggestions don't appear** | Check field isn't excluded; min 20 chars; debounce 1.5s |
| **Wrong text replaced** | Multi-line contenteditable fixed in v0.0.1 |
| **Ctrl+Z doesn't undo** | Fixed — uses `execCommand('insertText')` |
| **Spinner stuck** | Fixed — idle status now hides loading UI |

## Roadmap

- [ ] Chrome Web Store publication
- [ ] Per-site model selection
- [ ] Custom prompt templates
- [X] Translation support (FR ↔ EN via suggestion icon)
- [ ] Keyboard shortcut customization
- [ ] Firefox port (MV3)

## License

MIT — see [LICENSE](LICENSE)

## Links

- **Website:** https://oussemaharrbi.tn
- **Issues:** https://github.com/xvarusx/writing-assistant/issues
- **Ollama:** https://ollama.com