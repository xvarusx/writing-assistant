import type { PlatformName, WebmailPlatform } from '../shared/insertion/types.ts';

export interface EditableFrame {
  frameId: string;
  frameReference: Window | null;
  origin: string;
  isTopFrame: boolean;
  isCrossOrigin: boolean;
  platform: WebmailPlatform | null;
  editorElement: HTMLElement | null;
  lastFocused: number;
  isPopOut: boolean;
  openerFrameId?: string;
}

export const MAX_FRAMES = 50;

/** RFC 4122 v4 identifier, used once per frame lifetime. */
export function generateFrameId(): string {
  const cryptoApi = globalThis.crypto;
  if (typeof cryptoApi.randomUUID === 'function') {
    return cryptoApi.randomUUID();
  }

  const bytes = new Uint8Array(16);
  if (typeof cryptoApi.getRandomValues === 'function') {
    cryptoApi.getRandomValues(bytes);
  } else {
    for (let index = 0; index < bytes.length; index++) {
      bytes[index] = Math.floor(Math.random() * 256);
    }
  }

  // Version 4 and RFC 4122 variant bits.
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;

  const hex: string[] = [];
  for (const byte of bytes) {
    hex.push(byte.toString(16).padStart(2, '0'));
  }
  const joined = hex.join('');
  return `${joined.slice(0, 8)}-${joined.slice(8, 12)}-${joined.slice(12, 16)}-${joined.slice(16, 20)}-${joined.slice(20)}`;
}

/**
 * In-memory registry of frames that may own an editable editor. It is cleared
 * on page unload and never persisted, so it cannot leak editor content across
 * sessions.
 */
export class FrameRegistry {
  private readonly frames = new Map<string, EditableFrame>();
  private focusedFrameId: string | null = null;

  register(frame: EditableFrame): boolean {
    const existing = this.frames.get(frame.frameId);
    if (!existing && this.frames.size >= MAX_FRAMES) {
      return false;
    }
    this.frames.set(frame.frameId, frame);
    return true;
  }

  unregister(frameId: string): void {
    this.frames.delete(frameId);
    if (this.focusedFrameId === frameId) {
      this.focusedFrameId = null;
    }
  }

  get(frameId: string): EditableFrame | undefined {
    return this.frames.get(frameId);
  }

  getFocused(): EditableFrame | null {
    if (this.focusedFrameId === null) {
      return null;
    }
    return this.frames.get(this.focusedFrameId) ?? null;
  }

  setFocused(frameId: string): void {
    const frame = this.frames.get(frameId);
    if (!frame) {
      return;
    }
    frame.lastFocused = Date.now();
    this.focusedFrameId = frameId;
  }

  getByPlatform(platform: PlatformName): EditableFrame[] {
    return this.all().filter((frame) => frame.platform?.name === platform);
  }

  all(): EditableFrame[] {
    return Array.from(this.frames.values());
  }

  get size(): number {
    return this.frames.size;
  }

  clear(): void {
    this.frames.clear();
    this.focusedFrameId = null;
  }
}
