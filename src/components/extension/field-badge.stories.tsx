import type { Meta, StoryObj } from '@storybook/react-vite';
import { FieldBadge } from './field-badge.tsx';

const meta = {
  title: 'Extension/Field Badge',
  component: FieldBadge,
  args: {
    children: 'Translation',
    tone: 'translation',
    dot: true,
  },
  argTypes: {
    tone: {
      control: 'select',
      options: ['translation', 'improvement', 'generation', 'destructive', 'success', 'muted'],
    },
    dot: { control: 'boolean' },
  },
} satisfies Meta<typeof FieldBadge>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Translation: Story = {};

export const Issues: Story = {
  args: { tone: 'destructive', children: '2 issues' },
};

export const Generate: Story = {
  args: { tone: 'generation', children: 'Generate' },
};

export const Connected: Story = {
  args: { tone: 'success', children: 'Connected' },
};

export const Suggestion: Story = {
  args: { tone: 'improvement', children: '1 suggestion' },
};

export const OnDevice: Story = {
  args: { tone: 'success', children: 'On your device' },
};

export const Muted: Story = {
  args: { tone: 'muted', children: 'Paused' },
};

export const NoDot: Story = {
  args: { dot: false, children: 'Translation' },
};

export const LongLabel: Story = {
  args: { children: 'Translation available', className: 'max-w-[140px]' },
};

export const AllVariants: Story = {
  render: () => (
    <div className="flex flex-wrap items-center gap-2">
      <FieldBadge tone="translation">Translation</FieldBadge>
      <FieldBadge tone="destructive">2 issues</FieldBadge>
      <FieldBadge tone="generation">Generate</FieldBadge>
      <FieldBadge tone="success">Connected</FieldBadge>
      <FieldBadge tone="improvement">1 suggestion</FieldBadge>
      <FieldBadge tone="success">On your device</FieldBadge>
      <FieldBadge tone="muted">Paused</FieldBadge>
    </div>
  ),
};
