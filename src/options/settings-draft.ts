/**
 * Options-page settings draft controller.
 *
 * Pure state machine (no React, no chrome.*) for the saved/draft/saving/error
 * transitions in `data-model.md § 6`. The options component wraps it with
 * `useSyncExternalStore`, and it is unit-tested directly.
 */

import { mergeSettings } from '../shared/settings/merge.ts';
import type { DeepPartial, ExtensionSettings } from '../shared/types.ts';

export interface SettingsDraftState {
  saved: ExtensionSettings;
  draft: ExtensionSettings;
  dirty: boolean;
  saving: boolean;
  error: string | null;
  notice: string | null;
  /** Incremented on every confirmed save; drives the success toast. */
  savedAt: number;
}

export interface SettingsDraftIo {
  save: (settings: ExtensionSettings) => Promise<ExtensionSettings>;
  reload: () => Promise<ExtensionSettings>;
}

function deepEqual(left: unknown, right: unknown): boolean {
  if (left === right) {
    return true;
  }
  if (Array.isArray(left) && Array.isArray(right)) {
    return (
      left.length === right.length && left.every((value, index) => deepEqual(value, right[index]))
    );
  }
  if (typeof left === 'object' && left !== null && typeof right === 'object' && right !== null) {
    const leftRecord = left as Record<string, unknown>;
    const rightRecord = right as Record<string, unknown>;
    const leftKeys = Object.keys(leftRecord);
    const rightKeys = Object.keys(rightRecord);
    return (
      leftKeys.length === rightKeys.length &&
      leftKeys.every((key) => deepEqual(leftRecord[key], rightRecord[key]))
    );
  }
  return false;
}

export class SettingsDraftController {
  private state: SettingsDraftState;
  private readonly listeners = new Set<() => void>();
  private readonly io: SettingsDraftIo;
  private inFlight = false;

  constructor(initial: ExtensionSettings, io: SettingsDraftIo) {
    this.io = io;
    this.state = {
      saved: initial,
      draft: initial,
      dirty: false,
      saving: false,
      error: null,
      notice: null,
      savedAt: 0,
    };
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getState = (): SettingsDraftState => this.state;

  private setState(patch: Partial<SettingsDraftState>): void {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) {
      listener();
    }
  }

  edit(patch: DeepPartial<ExtensionSettings>): void {
    const draft = mergeSettings(this.state.draft, patch);
    this.setState({
      draft,
      dirty: !deepEqual(this.state.saved, draft),
      error: null,
    });
  }

  /** Adopt a snapshot after the first load or a forced reset. */
  reset(settings: ExtensionSettings): void {
    this.setState({
      saved: settings,
      draft: settings,
      dirty: false,
      saving: false,
      error: null,
      notice: null,
    });
  }

  discard(): void {
    this.setState({
      draft: this.state.saved,
      dirty: false,
      error: null,
      notice: null,
    });
  }

  /**
   * Persist the current draft. A second submit while one is in flight is
   * ignored. If the user edits while saving, the confirmed snapshot becomes
   * `saved` but the newer draft is preserved.
   */
  async save(): Promise<void> {
    if (this.inFlight || !this.state.dirty) {
      return;
    }
    const submitted = this.state.draft;
    this.inFlight = true;
    this.setState({ saving: true, error: null, notice: null });

    try {
      const persisted = await this.io.save(submitted);
      const draftUnchanged = this.state.draft === submitted;
      this.setState({
        saved: persisted,
        ...(draftUnchanged ? { draft: persisted } : {}),
        dirty: !draftUnchanged,
        saving: false,
        error: null,
        savedAt: Date.now(),
      });
    } catch (error) {
      this.setState({
        saving: false,
        error: error instanceof Error ? error.message : 'Saving settings failed.',
      });
    } finally {
      this.inFlight = false;
    }
  }

  /**
   * Re-read after a storage change. With a clean draft the page adopts the new
   * snapshot; with unsaved edits it keeps them and shows a non-blocking notice.
   */
  async refreshFromExternalChange(): Promise<void> {
    try {
      const persisted = await this.io.reload();
      if (this.state.dirty) {
        this.setState({
          saved: persisted,
          dirty: !deepEqual(persisted, this.state.draft),
          notice: 'Stored settings changed in another tab.',
        });
      } else {
        this.setState({
          saved: persisted,
          draft: persisted,
          dirty: false,
          notice: null,
        });
      }
    } catch {
      this.setState({ notice: 'Could not refresh settings from storage.' });
    }
  }

  setError(message: string): void {
    this.setState({ error: message });
  }

  clearError(): void {
    this.setState({ error: null });
  }
}
