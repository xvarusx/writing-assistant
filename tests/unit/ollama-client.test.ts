import { describe, expect, it, vi } from 'vitest';
import { normalizeEndpoint, OllamaClient } from '../../src/background/ollama-client.ts';
import { OllamaClientError } from '../../src/shared/errors.ts';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('normalizeEndpoint', () => {
  it('trims whitespace and trailing slashes', () => {
    expect(normalizeEndpoint('  http://127.0.0.1:11434///  ')).toBe('http://127.0.0.1:11434');
  });

  it('rejects empty, malformed, or unsupported protocol URLs', () => {
    expect(() => normalizeEndpoint('')).toThrow(OllamaClientError);
    expect(() => normalizeEndpoint('not-a-url')).toThrow(OllamaClientError);
    expect(() => normalizeEndpoint('ftp://127.0.0.1:11434')).toThrow(OllamaClientError);
  });
});

describe('OllamaClient.checkConnection', () => {
  it('returns connected status and detects configured model', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({
        models: [
          {
            name: 'qwen3:4b',
            model: 'qwen3:4b',
            size: 2_500_000_000,
            details: { parameter_size: '4.0B', quantization_level: 'Q4_K_M' },
          },
        ],
      }),
    );

    const client = new OllamaClient({ model: 'qwen3:4b' }, fetchMock);
    const status = await client.checkConnection();

    expect(status.connected).toBe(true);
    expect(status.hasConfiguredModel).toBe(true);
    expect(status.availableModels).toHaveLength(1);
    expect(status.availableModels[0]?.parameterSize).toBe('4.0B');
  });

  it('matches :latest when configured model omits tag', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({
        models: [{ name: 'qwen3:latest', model: 'qwen3:latest', size: 100 }],
      }),
    );

    const client = new OllamaClient({ model: 'qwen3' }, fetchMock);
    const status = await client.checkConnection();

    expect(status.connected).toBe(true);
    expect(status.hasConfiguredModel).toBe(true);
  });

  it('handles connection errors gracefully', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockRejectedValue(new TypeError('fetch failed'));

    const client = new OllamaClient({}, fetchMock);
    const status = await client.checkConnection();

    expect(status.connected).toBe(false);
    expect(status.error?.code).toBe('CONNECTION_FAILED');
    expect(status.error?.retryable).toBe(true);
  });

  it('maps HTTP 403 to ORIGIN_FORBIDDEN with actionable guidance', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response('', { status: 403 }));

    const client = new OllamaClient({}, fetchMock);
    const status = await client.checkConnection();

    expect(status.connected).toBe(false);
    expect(status.error?.code).toBe('ORIGIN_FORBIDDEN');
    expect(status.error?.message).toContain('OLLAMA_ORIGINS');
  });
});

describe('OllamaClient.correctText', () => {
  it('rejects empty or whitespace-only input before calling Ollama', async () => {
    const fetchMock = vi.fn<typeof fetch>();
    const client = new OllamaClient({}, fetchMock);

    await expect(client.correctText({ text: '   \n  ' })).rejects.toMatchObject({
      code: 'INVALID_INPUT',
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sends /api/chat payload with think=false, num_ctx=4096, and structured format', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({
        model: 'qwen3:4b',
        message: {
          role: 'assistant',
          content: JSON.stringify({
            correctedText: 'I am very interested in this opportunity.',
            changed: true,
          }),
        },
      }),
    );

    const client = new OllamaClient({}, fetchMock);
    const result = await client.correctText({
      text: 'I am very intersted in this opprotunity.',
      language: 'en',
      requestId: 1,
    });

    expect(result.correctedText).toBe('I am very interested in this opportunity.');
    expect(result.changed).toBe(true);
    expect(result.requestId).toBe(1);
    expect(result.model).toBe('qwen3:4b');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe('http://127.0.0.1:11434/api/chat');
    expect(typeof init?.body).toBe('string');
    const body = JSON.parse(init?.body as string) as Record<string, unknown>;
    expect(body['stream']).toBe(false);
    expect(body['think']).toBe(false);
    expect(body['format']).toBeDefined();
    expect((body['options'] as Record<string, unknown>)['num_ctx']).toBe(4096);
  });

  it('maps HTTP 404 to MODEL_NOT_FOUND', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(jsonResponse({ error: 'model "missing:latest" not found' }, 404));

    const client = new OllamaClient({ model: 'missing:latest' }, fetchMock);

    await expect(client.correctText({ text: 'Hello world test sentence.' })).rejects.toMatchObject({
      code: 'MODEL_NOT_FOUND',
      status: 404,
      retryable: false,
    });
  });

  it('rejects invalid JSON responses from Ollama', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({
        model: 'qwen3:4b',
        message: { role: 'assistant', content: 'not valid json' },
      }),
    );

    const client = new OllamaClient({}, fetchMock);

    await expect(client.correctText({ text: 'Hello world test sentence.' })).rejects.toMatchObject({
      code: 'INVALID_RESPONSE',
    });
  });

  it('distinguishes caller cancellation (ABORTED) from timeout (TIMEOUT)', async () => {
    const abortController = new AbortController();
    const fetchMock = vi.fn<typeof fetch>((_url, init) => {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('Aborted', 'AbortError'));
        });
      });
    });

    const client = new OllamaClient({ timeoutMs: 5000 }, fetchMock);
    const pending = client.correctText({
      text: 'Bonjour tout le monde.',
      signal: abortController.signal,
    });

    abortController.abort();
    await expect(pending).rejects.toMatchObject({ code: 'ABORTED', retryable: false });

    const timeoutClient = new OllamaClient({ timeoutMs: 15 }, fetchMock);
    await expect(
      timeoutClient.correctText({ text: 'Bonjour tout le monde.' }),
    ).rejects.toMatchObject({
      code: 'TIMEOUT',
      retryable: true,
    });
  });
});
