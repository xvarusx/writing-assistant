import type { Meta, StoryObj } from '@storybook/react-vite';
import { HookChip } from './hook-chip.tsx';

const meta = {
  title: 'Extension/Hook Chip',
  component: HookChip,
  args: { label: 'Generate' },
} satisfies Meta<typeof HookChip>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const CustomLabel: Story = { args: { label: 'Draft reply' } };
export const Disabled: Story = { args: { disabled: true } };
