import * as React from 'react';
import { SettingsDraftController, type SettingsDraftIo } from './settings-draft.ts';
import type { ExtensionSettings } from '../shared/types.ts';

/** React binding for the pure options draft controller. */
export function useSettingsDraft(
  initial: ExtensionSettings,
  io: SettingsDraftIo,
): SettingsDraftController {
  const [controller] = React.useState(() => new SettingsDraftController(initial, io));
  React.useSyncExternalStore(controller.subscribe, controller.getState, controller.getState);
  return controller;
}
