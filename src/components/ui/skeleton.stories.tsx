import type { Meta, StoryObj } from '@storybook/react-vite';
import { Skeleton } from './skeleton.tsx';

const meta = {
  title: 'UI/Skeleton',
  component: Skeleton,
  decorators: [
    (Story) => (
      <div className="w-[240px] space-y-2">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Skeleton>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Line: Story = { args: { className: 'w-[120px]' } };
export const Block: Story = { args: { className: 'h-24 w-full' } };
export const Paragraph: Story = {
  render: () => (
    <div className="space-y-2">
      <Skeleton className="w-[120px]" />
      <Skeleton className="w-[84px]" />
      <Skeleton className="w-full" />
    </div>
  ),
};
