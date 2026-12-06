import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../../src/shared/settings/schema.ts';
import { SettingsDraftController } from '../../src/options/settings-draft.ts';
import type { ExtensionSettings } from '../../src/shared/types.ts';

function controllerWith(
  save: (settings: ExtensionSettings) => Promise<ExtensionSettings>,
  reload: () => Promise<ExtensionSettings> = () => Promise.resolve(DEFAULT_SETTINGS),
): SettingsDraftController {
  return new SettingsDraftController(DEFAULT_SETTINGS, { save, reload });
}

describe('settings draft controller', () => {
  it('tracks dirty state and discards back to the saved snapshot', () => {
    const controller = controllerWith((settings) => Promise.resolve(settings));

    controller.edit({ model: 'draft:1b' });
    expect(controller.getState().dirty).toBe(true);

    controller.discard();
    expect(controller.getState().draft).toEqual(DEFAULT_SETTINGS);
    expect(controller.getState().dirty).toBe(false);
  });

  it('ignores a second submit while saving and preserves a newer draft', async () => {
    const deferred: { resolve: ((settings: ExtensionSettings) => void) | null } = {
      resolve: null,
    };
    const save = vi.fn(
      () =>
        new Promise<ExtensionSettings>((resolve) => {
          deferred.resolve = resolve;
        }),
    );
    const controller = controllerWith(save);

    controller.edit({ model: 'first:1b' });
    const first = controller.save();
    const second = controller.save();

    expect(save).toHaveBeenCalledTimes(1);

    controller.edit({ model: 'newer:1b' });
    deferred.resolve?.({ ...DEFAULT_SETTINGS, model: 'first:1b' });
    await Promise.all([first, second]);

    const state = controller.getState();
    expect(state.saved.model).toBe('first:1b');
    expect(state.draft.model).toBe('newer:1b');
    expect(state.dirty).toBe(true);
    expect(state.saving).toBe(false);
  });

  it('keeps the draft dirty and shows the real error when saving fails', async () => {
    const controller = controllerWith(() => Promise.reject(new Error('QUOTA_BYTES exceeded')));

    controller.edit({ debounceMs: 100 });
    await controller.save();

    const state = controller.getState();
    expect(state.error).toBe('QUOTA_BYTES exceeded');
    expect(state.draft.debounceMs).toBe(100);
    expect(state.dirty).toBe(true);
    expect(state.saving).toBe(false);
  });

  it('adopts an external change when clean and notifies when dirty', async () => {
    const external = { ...DEFAULT_SETTINGS, model: 'external:1b' };
    const controller = controllerWith(
      (settings) => Promise.resolve(settings),
      () => Promise.resolve(external),
    );

    await controller.refreshFromExternalChange();
    expect(controller.getState().draft.model).toBe('external:1b');

    controller.edit({ model: 'mine:1b' });
    await controller.refreshFromExternalChange();

    expect(controller.getState().draft.model).toBe('mine:1b');
    expect(controller.getState().saved.model).toBe('external:1b');
    expect(controller.getState().notice).toBe('Stored settings changed in another tab.');
  });
});
