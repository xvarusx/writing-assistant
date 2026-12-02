import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { SuggestionCard } from './suggestion-card.tsx';

const meta = {
  title: 'Extension/Suggestion Card',
  component: SuggestionCard,
  args: {
    kind: 'translation',
    kindLabel: 'Translation to English',
    state: 'ready',
    onReplace: fn(),
    onCopy: fn(),
    onRegenerate: fn(),
    onMore: fn(),
    onClose: fn(),
  },
  argTypes: {
    kind: { control: 'select', options: ['translation', 'improvement', 'generation'] },
    state: { control: 'select', options: ['ready', 'loading', 'streaming', 'error'] },
  },
} satisfies Meta<typeof SuggestionCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Translation: Story = {
  args: {
    original: 'Merci pour ta réactivité, je relis le brouillon cet après-midi.',
    suggestion: "Thanks for the quick turnaround — I'll review the draft this afternoon.",
  },
};

export const Improvement: Story = {
  args: {
    kind: 'improvement',
    kindLabel: 'Improvement',
    original: 'Thanks for the quick turnaround, I will review the draft this afternoon.',
    suggestion: "Thanks for the quick turnaround. I'll review the draft this afternoon.",
    meta: 'Clearer · shorter',
  },
};

export const Generated: Story = {
  args: {
    kind: 'generation',
    kindLabel: 'Generated draft',
    suggestion:
      "Happy to help — I'll send the updated deck by Tuesday and flag anything that needs your call.",
    meta: 'Warm · 2 sentences',
  },
};

export const Loading: Story = {
  args: { state: 'loading', kindLabel: 'Generating…' },
};

export const Streaming: Story = {
  args: {
    state: 'streaming',
    kindLabel: 'Generated draft',
    kind: 'generation',
    suggestion: 'Happy to help — I will send the updated deck',
    meta: 'Writing…',
  },
};

export const Error: Story = {
  args: { state: 'error', kindLabel: 'Generation failed' },
};

export const LongText: Story = {
  args: {
    kind: 'improvement',
    kindLabel: 'Improvement',
    original:
      'I wanted to follow up on the proposal we discussed last week and check whether you had any questions about the timeline, the budget, or the scope before we move ahead.',
    suggestion:
      'I wanted to follow up on last week’s proposal and see whether you have questions about the timeline, budget, or scope before we move ahead.',
    meta: 'Clearer · same meaning',
  },
};
