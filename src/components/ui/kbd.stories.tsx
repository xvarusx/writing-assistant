import type { Meta, StoryObj } from '@storybook/react-vite';
import { Kbd } from './kbd.tsx';

const meta = {
  title: 'UI/Kbd',
  component: Kbd,
  args: { children: 'Ctrl' },
} satisfies Meta<typeof Kbd>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Single: Story = {};
export const Combo: Story = {
  render: () => (
    <span className="inline-flex items-center gap-1">
      <Kbd>Ctrl</Kbd>
      <Kbd>Enter</Kbd>
    </span>
  ),
};
export const Command: Story = { args: { children: '⌘K' } };
export const Long: Story = { args: { children: 'Shift' } };
