import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { HookCard } from './hook-card.tsx';

const meta = {
  title: 'Extension/Hook Card',
  component: HookCard,
  args: {
    value: 'Thank them for the quick reply and confirm Tuesday.',
    tone: 'warm',
    onValueChange: fn(),
    onToneChange: fn(),
    onGenerate: fn(),
    onClose: fn(),
  },
} satisfies Meta<typeof HookCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Idle: Story = {};

export const Empty: Story = {
  args: { value: '' },
};

export const Generating: Story = {
  args: { generating: true },
};

export const Error: Story = {
  args: { error: "Can't reach your model. Check that Ollama is running." },
};

export const LongPrompt: Story = {
  args: {
    value:
      'Thank them for the quick reply, confirm Tuesday, and ask whether they want the updated deck before the call so there is time to review it.',
  },
};

export const Neutral: Story = {
  args: { tone: 'neutral' },
};
