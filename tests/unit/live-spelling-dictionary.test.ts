// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { LiveSpellingController } from '../../src/content/live-spelling/controller.ts';
import { DEFAULT_SETTINGS } from '../../src/shared/default.ts';
import type { SpellParagraphResult } from '../../src/shared/spell/types.ts';

interface SessionLike {
  fieldKey: string;
  renderer: unknown;
  spans: Array<{ word: string; start: number; end: number }>;
}

interface ControllerInternals {
  currentSession: SessionLike | null;
  handleCheckResponse(data: {
    requestId: number;
    fieldKey: string;
    available: boolean;
    dominantLanguage: 'en' | 'fr' | 'unknown';
    paragraphs: SpellParagraphResult[];
  }): void;
}

function createController(dictionary: string[]): {
  controller: LiveSpellingController;
  textarea: HTMLTextAreaElement;
} {
  const controller = new LiveSpellingController({
    settings: DEFAULT_SETTINGS,
    hostname: 'example.test',
    dictionary,
  });
  const textarea = document.createElement('textarea');
  document.body.appendChild(textarea);
  controller.onFocusIn(textarea);
  return { controller, textarea };
}

function respond(
  controller: LiveSpellingController,
  text: string,
  words: Array<{ word: string; start: number; end: number }>,
): Array<{ word: string }> {
  const internals = controller as unknown as ControllerInternals;
  const session = internals.currentSession;
  expect(session).not.toBeNull();
  if (!session) {
    return [];
  }
  session.renderer = null;
  const paragraph: SpellParagraphResult = {
    id: 'p0',
    start: 0,
    end: text.length,
    language: 'en',
    words: words.map((word) => ({
      ...word,
      normalized: word.word.toLowerCase(),
      language: 'en',
    })),
  };
  internals.handleCheckResponse({
    requestId: 1,
    fieldKey: session.fieldKey,
    available: true,
    dominantLanguage: 'en',
    paragraphs: [paragraph],
  });
  return session.spans;
}

describe('live spelling personal dictionary', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('does not underline protected words', () => {
    const { controller } = createController(['Oussema']);
    const spans = respond(controller, 'Oussema wrote teh report', [
      { word: 'Oussema', start: 0, end: 7 },
      { word: 'teh', start: 14, end: 17 },
    ]);

    expect(spans.map((span) => span.word)).toEqual(['teh']);
  });

  it('protects capitalization variants and accents', () => {
    const { controller } = createController(['café']);
    const spans = respond(controller, 'CAFÉ and cafe', [
      { word: 'CAFÉ', start: 0, end: 4 },
      { word: 'cafe', start: 9, end: 13 },
    ]);

    expect(spans.map((span) => span.word)).toEqual(['cafe']);
  });

  it('rechecks immediately when the dictionary changes', () => {
    const { controller } = createController([]);
    const internals = controller as unknown as {
      updateDictionary(words: readonly string[]): void;
      checkTimer: ReturnType<typeof setTimeout> | null;
    };

    if (internals.checkTimer !== null) {
      clearTimeout(internals.checkTimer);
      internals.checkTimer = null;
    }

    internals.updateDictionary(['Oussema']);
    expect(internals.checkTimer).not.toBeNull();
    controller.destroy();
  });
});
