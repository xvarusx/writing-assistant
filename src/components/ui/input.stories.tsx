import type { Meta, StoryObj } from '@storybook/react-vite';
import { ChevronDown } from 'lucide-react';
import { Input } from './input.tsx';

const meta = {
  title: 'UI/Input',
  component: Input,
  args: { placeholder: 'e.g. more formal' },
  decorators: [
    (Story) => (
      <div className="w-[230px]">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Input>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Filled: Story = {
  args: { defaultValue: 'llama3.2:3b' },
};

export const Focused: Story = {
  args: { defaultValue: 'Focused', autoFocus: true },
};

export const Disabled: Story = {
  args: { defaultValue: 'Disabled', disabled: true },
};

export const Error: Story = {
  args: { defaultValue: 'Bad value', 'aria-invalid': true },
};

export const Select: Story = {
  render: (args) => (
    <div className="relative">
      <Input {...args} readOnly className="pr-9" />
      <ChevronDown
        className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden="true"
      />
    </div>
  ),
  args: { defaultValue: 'llama3.2:3b' },
};

export const LongValue: Story = {
  args: { defaultValue: 'a-very-long-model-identifier-that-should-not-overflow-the-field' },
};
