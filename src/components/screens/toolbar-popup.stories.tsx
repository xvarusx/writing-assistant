import * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { ToolbarPopup, type ToolbarFeatures } from './toolbar-popup.tsx';

const meta = {
  title: 'Screens/Toolbar Popup',
  component: ToolbarPopup,
  args: {
    status: 'connected',
    model: 'qwen2.5:7b',
    language: 'Auto (EN/FR)',
    sites: '12 active',
    features: { spelling: true, tone: true, translation: false, generation: true },
    onFeatureChange: fn(),
    onOpenLanguage: fn(),
    onOpenSites: fn(),
    onSettings: fn(),
    onPrimaryAction: fn(),
    onOpenSettings: fn(),
  },
  argTypes: {
    status: { control: 'select', options: ['connected', 'connecting', 'disconnected'] },
  },
} satisfies Meta<typeof ToolbarPopup>;

export default meta;
type Story = StoryObj<typeof meta>;

function ControlledToolbar(props: React.ComponentProps<typeof ToolbarPopup>): React.JSX.Element {
  const [features, setFeatures] = React.useState<ToolbarFeatures>(
    props.features ?? { spelling: true, tone: true, translation: false, generation: true },
  );
  return (
    <ToolbarPopup
      {...props}
      features={features}
      onFeatureChange={(feature, value) => {
        setFeatures((current) => ({ ...current, [feature]: value }));
        props.onFeatureChange?.(feature, value);
      }}
    />
  );
}

export const Connected: Story = {
  render: (args) => <ControlledToolbar {...args} />,
};

export const Disconnected: Story = {
  args: { status: 'disconnected', model: '—' },
  render: (args) => <ControlledToolbar {...args} />,
};

export const Connecting: Story = {
  args: { status: 'connecting', model: 'Connecting…' },
  render: (args) => <ControlledToolbar {...args} />,
};

export const Unreachable: Story = {
  args: { status: 'disconnected', model: 'Unreachable', sites: '0 active' },
  render: (args) => <ControlledToolbar {...args} />,
};
