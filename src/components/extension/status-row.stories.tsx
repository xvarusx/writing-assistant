import type { Meta, StoryObj } from '@storybook/react-vite';
import { StatusRow } from './status-row.tsx';

const meta = {
  title: 'Extension/Status Row',
  component: StatusRow,
  args: { label: 'Model', value: 'qwen2.5:7b', tone: 'ok' },
  argTypes: {
    tone: { control: 'select', options: ['ok', 'idle', 'warn', 'error'] },
    chevron: { control: 'boolean' },
  },
  decorators: [
    (Story) => (
      <div className="w-[260px]">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof StatusRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Ok: Story = {};
export const Idle: Story = { args: { tone: 'idle', label: 'Language', value: 'Auto' } };
export const Warn: Story = { args: { tone: 'warn', label: 'Sites', value: '12 paused' } };
export const Error: Story = { args: { tone: 'error', label: 'Server', value: 'Unreachable' } };

export const Chevron: Story = {
  args: { tone: 'idle', label: 'Sites', value: '12 paused', chevron: true },
};

export const LongValue: Story = {
  args: {
    tone: 'error',
    label: 'Server',
    value: 'Unreachable at localhost:11434',
    chevron: true,
  },
};

export const AllTones: Story = {
  render: () => (
    <div className="flex flex-col">
      <StatusRow tone="ok" label="Model" value="qwen2.5:7b" />
      <StatusRow tone="idle" label="Language" value="Auto" />
      <StatusRow tone="warn" label="Sites" value="12 paused" chevron />
      <StatusRow tone="error" label="Server" value="Unreachable" chevron />
    </div>
  ),
};
