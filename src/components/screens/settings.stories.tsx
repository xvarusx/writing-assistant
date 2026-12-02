import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { Settings } from './settings.tsx';

const meta = {
  title: 'Screens/Settings',
  component: Settings,
  args: {
    defaultTab: 'general',
    onFeatureChange: fn(),
    onBehaviorChange: fn(),
    onBackendChange: fn(),
    onSiteChange: fn(),
    onDictionaryRemove: fn(),
    onAddSite: fn(),
    onDisableAllSites: fn(),
    onAddWord: fn(),
    onExport: fn(),
    onImport: fn(),
    onClearDictionary: fn(),
    onTestConnection: fn(),
    onCancel: fn(),
    onSave: fn(),
    onClose: fn(),
  },
  argTypes: {
    defaultTab: { control: 'select', options: ['general', 'model', 'sites', 'dictionary'] },
  },
} satisfies Meta<typeof Settings>;

export default meta;
type Story = StoryObj<typeof meta>;

export const General: Story = {};

export const Model: Story = {
  args: { defaultTab: 'model' },
};

export const Sites: Story = {
  args: { defaultTab: 'sites' },
};

export const Dictionary: Story = {
  args: { defaultTab: 'dictionary' },
};

export const ModelDisconnected: Story = {
  args: {
    defaultTab: 'model',
    connection: { connected: false, value: 'Unreachable at localhost:11434' },
  },
};
