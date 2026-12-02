import type { Meta, StoryObj } from '@storybook/react-vite';
import { Textarea } from './textarea.tsx';

const meta = {
  title: 'UI/Textarea',
  component: Textarea,
  args: { placeholder: 'Ask for a rewrite…' },
  decorators: [
    (Story) => (
      <div className="w-[230px]">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Textarea>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Filled: Story = {
  args: { defaultValue: 'Thank them for the quick reply and confirm Tuesday.' },
};

export const Focused: Story = {
  args: { defaultValue: 'Focused textarea', autoFocus: true },
};

export const Disabled: Story = {
  args: { defaultValue: 'Disabled', disabled: true },
};

export const LongText: Story = {
  args: {
    defaultValue:
      'Thank them for the quick reply and confirm Tuesday. Add a short note about the agenda and the documents they should bring.',
    className: 'h-32',
  },
};
