/**
 * Deterministic Ollama stand-in for extension e2e runs.
 *
 * The extension's background service worker talks to a real HTTP origin, so
 * mocking at the network layer (rather than in the page) keeps the whole
 * extension ⇄ Ollama path under test. The real client calls `/api/tags` and
 * `/api/chat` with a JSON schema in `format`, and expects `message.content`
 * to hold a JSON document matching that schema; both streaming (NDJSON) and
 * `stream: false` responses are supported.
 */
import { createServer } from 'node:http';

const MODEL = 'qwen2.5:7b';

const TRANSLATION = "Thanks for the quick turnaround — I'll review the draft this afternoon.";
const IMPROVEMENT = "Thanks for the quick turnaround. I'll review the draft this afternoon.";
const GENERATED = 'Happy to help — I will send the updated deck by Tuesday.';

const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET,POST,OPTIONS',
  'access-control-allow-headers': 'content-type',
  'cache-control': 'no-store',
};

/** Builds the JSON document the model is supposed to return for a request. */
function contentFor(payload) {
  const required = payload.format?.required ?? [];
  const conversation = JSON.stringify(payload.messages ?? payload.prompt ?? '');

  if (required.includes('translatedText') || /translat/i.test(conversation)) {
    return { translatedText: TRANSLATION };
  }
  if (required.includes('improvedText') || /improve/i.test(conversation)) {
    return { improvedText: IMPROVEMENT };
  }
  if (required.includes('subject')) {
    return { subject: 'Draft review for Tuesday', body: GENERATED };
  }
  if (required.includes('transformedText')) {
    return { transformedText: IMPROVEMENT, summary: 'Clearer and shorter' };
  }
  if (required.includes('correctedText')) {
    return { correctedText: IMPROVEMENT, changed: true };
  }
  return { improvedText: IMPROVEMENT };
}

const server = createServer((request, response) => {
  if (request.method === 'OPTIONS') {
    response.writeHead(204, cors).end();
    return;
  }

  const url = new URL(request.url ?? '/', 'http://localhost');
  let body = '';
  request.on('data', (chunk) => {
    body += chunk;
  });
  request.on('end', () => {
    if (url.pathname === '/api/version') {
      response.writeHead(200, { ...cors, 'content-type': 'application/json' });
      response.end(JSON.stringify({ version: '0.5.0-mock' }));
      return;
    }
    if (url.pathname === '/api/tags') {
      response.writeHead(200, { ...cors, 'content-type': 'application/json' });
      response.end(JSON.stringify({ models: [{ name: MODEL, model: MODEL }] }));
      return;
    }
    if (url.pathname === '/api/generate' || url.pathname === '/api/chat') {
      const payload = body ? JSON.parse(body) : {};
      const content = JSON.stringify(contentFor(payload));
      const isChat = url.pathname === '/api/chat';
      const delay = Number(url.searchParams.get('delay') ?? '5');

      if (payload.stream === true) {
        response.writeHead(200, { ...cors, 'content-type': 'application/x-ndjson' });
        const words = content.split(' ');
        let index = 0;
        const tick = () => {
          if (index >= words.length) {
            const done = isChat
              ? { model: MODEL, message: { role: 'assistant', content: '' }, done: true }
              : { model: MODEL, response: '', done: true };
            response.write(`${JSON.stringify(done)}\n`);
            response.end();
            return;
          }
          const chunk = `${words[index]}${index === words.length - 1 ? '' : ' '}`;
          index += 1;
          const part = isChat
            ? { model: MODEL, message: { role: 'assistant', content: chunk }, done: false }
            : { model: MODEL, response: chunk, done: false };
          response.write(`${JSON.stringify(part)}\n`);
          setTimeout(tick, delay);
        };
        tick();
        return;
      }

      const result = isChat
        ? {
            model: MODEL,
            created_at: new Date().toISOString(),
            message: { role: 'assistant', content },
            done: true,
            done_reason: 'stop',
          }
        : { model: MODEL, response: content, done: true };
      response.writeHead(200, { ...cors, 'content-type': 'application/json' });
      response.end(JSON.stringify(result));
      return;
    }
    response.writeHead(404, cors).end('not found');
  });
});

server.listen(11435, '127.0.0.1', () => {
  console.log('mock Ollama on http://127.0.0.1:11435');
});
