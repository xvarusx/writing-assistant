import type { Meta, StoryObj } from '@storybook/react-vite';
import { Slider } from './slider.tsx';

const meta = {
  title: 'UI/Slider',
  component: Slider,
  decorators: [
    (Story) => (
      <div className="w-[160px] py-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Slider>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: { defaultValue: [60], max: 100, step: 1, 'aria-label': 'Creativity' },
};

export const Disabled: Story = {
  args: { defaultValue: [60], max: 100, step: 1, disabled: true, 'aria-label': 'Creativity' },
};
