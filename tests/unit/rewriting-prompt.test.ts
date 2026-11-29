import { describe, expect, it } from 'vitest';
import {
  buildEmailDraftMessages,
  buildRewritingMessages,
  EMAIL_DRAFT_RESPONSE_SCHEMA,
  validateEmailDraftResponse,
  validateRewritingResponse,
  type TransformAction,
} from '../../src/prompts/rewriting.ts';

describe('rewriting prompts', () => {
  it('builds distinct system instructions for each tone transformation action', () => {
    const actions: TransformAction[] = [
      'make_formal',
      'make_concise',
      'continue_writing',
      'expand',
    ];
    const goals = new Set<string>();

    for (const action of actions) {
      const messages = buildRewritingMessages('Hey whats up check this out', action, 'en');
      expect(messages).toHaveLength(2);
      expect(messages[0]?.role).toBe('system');
      expect(messages[0]?.content).toContain('Target language: English');
      const goal = messages[0]?.content.split('\n').find((line) => line.startsWith('Goal:'));
      expect(goal).toBeDefined();
      goals.add(goal ?? '');
      expect(messages[1]).toEqual({
        role: 'user',
        content: 'Hey whats up check this out',
      });
    }

    // Every action must produce a genuinely different instruction.
    expect(goals.size).toBe(actions.length);
  });

  it('preserves the original language when no language is specified', () => {
    const messages = buildRewritingMessages('Bonjour tout le monde', 'make_formal');
    expect(messages[0]?.content).toContain('Detect and preserve the original language');
  });

  it('validates structured JSON output from Ollama', () => {
    const jsonStr = JSON.stringify({
      transformedText: 'Dear Sir, please review the attached document.',
      summary: 'Formal rewrite',
    });

    const parsed = validateRewritingResponse(jsonStr, 'hey check this attachment', 'make_formal');
    expect(parsed.transformedText).toBe('Dear Sir, please review the attached document.');
    expect(parsed.summary).toBe('Formal rewrite');
  });

  it('strips markdown code fences in response', () => {
    const fenced = '```json\n{"transformedText": "Concise text."}\n```';
    const parsed = validateRewritingResponse(fenced, 'Long text', 'make_concise');
    expect(parsed.transformedText).toBe('Concise text.');
  });

  it('rejects empty or malformed responses', () => {
    expect(() => validateRewritingResponse('', 'Original', 'expand')).toThrow();
    expect(() => validateRewritingResponse('{ bad json', 'Original', 'expand')).toThrow();
    expect(() =>
      validateRewritingResponse('{"transformedText": ""}', 'Original', 'expand'),
    ).toThrow();
  });
});

describe('email draft prompts', () => {
  it('builds a structured subject/body prompt for every tone', () => {
    expect(EMAIL_DRAFT_RESPONSE_SCHEMA.required).toEqual(['subject', 'body']);

    for (const tone of ['professional', 'friendly', 'concise'] as const) {
      const messages = buildEmailDraftMessages(
        'follow up on the report\nsend by Friday',
        tone,
        'en',
      );
      expect(messages).toHaveLength(2);
      expect(messages[0]?.role).toBe('system');
      expect(messages[0]?.content).toContain('{"subject": string, "body": string}');
      expect(messages[0]?.content).toContain('Target language: English');
      expect(messages[1]).toEqual({
        role: 'user',
        content: 'follow up on the report\nsend by Friday',
      });
    }
  });

  it('embeds distinct tone guidance for professional, friendly, and concise', () => {
    const professional = buildEmailDraftMessages('notes', 'professional', 'en')[0]?.content ?? '';
    const friendly = buildEmailDraftMessages('notes', 'friendly', 'en')[0]?.content ?? '';
    const concise = buildEmailDraftMessages('notes', 'concise', 'en')[0]?.content ?? '';

    expect(professional).toContain('Tone: professional');
    expect(friendly).toContain('Tone: friendly');
    expect(concise).toContain('Tone: brief and direct');
    expect(new Set([professional, friendly, concise]).size).toBe(3);
  });

  it('validates a structured email draft response and rejects malformed ones', () => {
    const draft = validateEmailDraftResponse(
      JSON.stringify({
        subject: 'Project update',
        body: 'Hello team,\n\nHere is the update.\n\nBest',
      }),
    );
    expect(draft.subject).toBe('Project update');
    expect(draft.body).toContain('Here is the update.');

    expect(() => validateEmailDraftResponse('')).toThrow();
    expect(() => validateEmailDraftResponse('{ nope')).toThrow();
    expect(() => validateEmailDraftResponse('{"subject": "", "body": "Hi"}')).toThrow();
    expect(() => validateEmailDraftResponse('{"subject": "Hi"}')).toThrow();
  });
});
