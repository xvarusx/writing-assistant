import { describe, expect, it } from 'vitest';
import { FrameRegistry, MAX_FRAMES, generateFrameId } from '../../src/content/frame-registry.ts';
import type { EditableFrame } from '../../src/content/frame-registry.ts';
import { GMAIL_PLATFORM, OUTLOOK_PLATFORM } from '../../src/content/platform-detector.ts';

function frame(frameId: string, platform = GMAIL_PLATFORM): EditableFrame {
  return {
    frameId,
    frameReference: null,
    origin: 'https://mail.google.com',
    isTopFrame: false,
    isCrossOrigin: false,
    platform,
    editorElement: null,
    lastFocused: 0,
    isPopOut: false,
  };
}

describe('generateFrameId', () => {
  it('returns a RFC 4122 v4 UUID', () => {
    expect(generateFrameId()).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });

  it('returns a different id each time', () => {
    expect(generateFrameId()).not.toBe(generateFrameId());
  });
});

describe('FrameRegistry', () => {
  it('registers, reads and unregisters frames', () => {
    const registry = new FrameRegistry();
    const entry = frame('a');
    expect(registry.register(entry)).toBe(true);
    expect(registry.get('a')).toBe(entry);
    expect(registry.size).toBe(1);

    registry.unregister('a');
    expect(registry.get('a')).toBeUndefined();
    expect(registry.size).toBe(0);
  });

  it('enforces the maximum number of frames', () => {
    const registry = new FrameRegistry();
    for (let index = 0; index < MAX_FRAMES; index++) {
      expect(registry.register(frame(`frame-${String(index)}`))).toBe(true);
    }
    expect(registry.register(frame('one-too-many'))).toBe(false);
    expect(registry.size).toBe(MAX_FRAMES);
    // Updating an existing frame is still allowed when full.
    expect(registry.register(frame('frame-0'))).toBe(true);
  });

  it('tracks the focused frame and its timestamp', () => {
    const registry = new FrameRegistry();
    registry.register(frame('a'));
    registry.register(frame('b'));

    registry.setFocused('b');
    expect(registry.getFocused()?.frameId).toBe('b');
    expect(registry.get('b')?.lastFocused).toBeGreaterThan(0);

    registry.unregister('b');
    expect(registry.getFocused()).toBeNull();
  });

  it('filters frames by platform', () => {
    const registry = new FrameRegistry();
    registry.register(frame('gmail'));
    registry.register(frame('outlook', OUTLOOK_PLATFORM));

    expect(registry.getByPlatform('gmail').map((entry) => entry.frameId)).toEqual(['gmail']);
    expect(registry.getByPlatform('outlook').map((entry) => entry.frameId)).toEqual(['outlook']);
  });
});
