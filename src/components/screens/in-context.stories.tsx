import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { FieldBadge } from '../extension/field-badge.tsx';
import { SuggestionCard } from '../extension/suggestion-card.tsx';
import { InContext } from './in-context.tsx';

const meta = {
  title: 'Screens/In Context',
  component: InContext,
  args: { variant: 'gmail-compose' },
  argTypes: {
    variant: { control: 'select', options: ['gmail-compose', 'gmail-thread', 'github-pr'] },
  },
  decorators: [
    (Story) => (
      <div className="p-6">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof InContext>;

export default meta;
type Story = StoryObj<typeof meta>;

const improvementCard = (
  <SuggestionCard
    kind="improvement"
    kindLabel="Improvement"
    original="Thanks for the quick turnaround, I will review the draft this afternoon."
    suggestion="Thanks for the quick turnaround. I'll review the draft this afternoon."
    meta="Clearer · shorter"
    onReplace={fn()}
    onCopy={fn()}
    onRegenerate={fn()}
    onClose={fn()}
  />
);

export const GmailCompose: Story = {
  args: {
    variant: 'gmail-compose',
    children: (
      <>
        <FieldBadge tone="improvement">1 suggestion</FieldBadge>
        <div className="w-full">{improvementCard}</div>
      </>
    ),
  },
};

export const GmailThread: Story = {
  args: {
    variant: 'gmail-thread',
    children: (
      <>
        <FieldBadge tone="translation">Translation</FieldBadge>
        <div className="w-full">
          <SuggestionCard
            kind="translation"
            kindLabel="Translation to English"
            original="Merci pour ta réactivité, je relis le brouillon cet après-midi."
            suggestion="Thanks for the quick turnaround — I'll review the draft this afternoon."
            onReplace={fn()}
            onCopy={fn()}
            onRegenerate={fn()}
            onClose={fn()}
          />
        </div>
      </>
    ),
  },
};

export const GitHubPR: Story = {
  args: {
    variant: 'github-pr',
    children: (
      <>
        <FieldBadge tone="destructive">1 spelling</FieldBadge>
        <FieldBadge tone="improvement">1 suggestion</FieldBadge>
      </>
    ),
  },
};
