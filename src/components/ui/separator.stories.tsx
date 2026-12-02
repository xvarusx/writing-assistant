import type { Meta, StoryObj } from '@storybook/react-vite';
import { Separator } from './separator.tsx';

const meta = {
  title: 'UI/Separator',
  component: Separator,
  decorators: [
    (Story) => (
      <div className="w-[320px] py-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Separator>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Horizontal: Story = {};
export const Vertical: Story = {
  args: { orientation: 'vertical', className: 'h-16' },
  decorators: [
    (Story) => (
      <div className="flex h-20 items-center">
        <Story />
      </div>
    ),
  ],
};
