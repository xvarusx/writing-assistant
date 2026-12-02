import type { Meta, StoryObj } from '@storybook/react-vite';
import { SuggestionCard } from './suggestion-card.tsx';
import { SuggestionPopover } from './suggestion-popover.tsx';

const meta = {
  title: 'Extension/Suggestion Popover',
  component: SuggestionPopover,
  args: { children: null },
  decorators: [
    (Story) => (
      <div className="p-6">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof SuggestionPopover>;

export default meta;
type Story = StoryObj<typeof meta>;

const translation = {
  kind: 'translation' as const,
  kindLabel: 'Translation to English',
  original: 'Merci pour ta réactivité, je relis le brouillon cet après-midi.',
  suggestion: "Thanks for the quick turnaround — I'll review the draft this afternoon.",
};

const improvement = {
  kind: 'improvement' as const,
  kindLabel: 'Improvement',
  original: 'Thanks for the quick turnaround, I will review the draft this afternoon.',
  suggestion: "Thanks for the quick turnaround. I'll review the draft this afternoon.",
  meta: 'Clearer · shorter',
};

export const Single: Story = {
  render: () => (
    <SuggestionPopover>
      <SuggestionCard {...translation} />
    </SuggestionPopover>
  ),
};

export const Multi: Story = {
  render: () => (
    <SuggestionPopover>
      <SuggestionCard {...translation} />
      <SuggestionCard {...improvement} />
    </SuggestionPopover>
  ),
};

export const Empty: Story = {
  render: () => (
    <SuggestionPopover>
      <div className="flex h-[120px] flex-col items-center justify-center gap-1 text-center">
        <p className="text-sm font-medium text-foreground">Type something first</p>
        <p className="text-12 text-muted-foreground">
          Add a sentence to the field and try again.
        </p>
      </div>
    </SuggestionPopover>
  ),
};
