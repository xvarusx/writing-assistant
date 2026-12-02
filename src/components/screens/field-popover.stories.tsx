import type * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import type { CorrectionMenuProps } from '../extension/correction-menu.tsx';
import type { HookCardProps } from '../extension/hook-card.tsx';
import type { SuggestionCardProps } from '../extension/suggestion-card.tsx';
import { FieldPopover } from './field-popover.tsx';

/**
 * Storybook cannot reduce the component's discriminated-union props to an
 * args shape, so the story surface uses a flat mirror of the same fields.
 */
interface FieldPopoverStoryProps {
  mode: 'correction' | 'suggestion' | 'generation' | 'multi' | 'empty';
  menu?: CorrectionMenuProps;
  card?: SuggestionCardProps | HookCardProps;
  label?: string;
  cards?: SuggestionCardProps[];
  title?: string;
  description?: string;
}

const FieldPopoverScreen = FieldPopover as unknown as React.ComponentType<FieldPopoverStoryProps>;

const meta = {
  title: 'Screens/Field Popover',
  component: FieldPopoverScreen,
  decorators: [
    (Story) => (
      <div className="p-6">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof FieldPopoverScreen>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Correction: Story = {
  args: {
    mode: 'correction',
    menu: {
      title: 'Spelling · 1 of 3',
      corrections: [
        { value: 'review', hint: '↵' },
        { value: 'revise' },
        { value: 'preview' },
      ],
      onSelect: fn(),
      onClose: fn(),
      onAddToDictionary: fn(),
    },
  },
};

export const Suggestion: Story = {
  args: {
    mode: 'suggestion',
    card: {
      kind: 'improvement',
      kindLabel: 'Improvement',
      original: 'Thanks for the quick turnaround, I will review the draft this afternoon.',
      suggestion: "Thanks for the quick turnaround. I'll review the draft this afternoon.",
      meta: 'Clearer · shorter · On your device',
      onReplace: fn(),
      onCopy: fn(),
      onRegenerate: fn(),
      onMore: fn(),
      onClose: fn(),
    },
  },
};

export const Generation: Story = {
  args: {
    mode: 'generation',
    card: {
      value: 'Thank them for the quick reply and confirm Tuesday.',
      tone: 'warm',
      onValueChange: fn(),
      onToneChange: fn(),
      onGenerate: fn(),
      onClose: fn(),
    },
  },
};

export const Multi: Story = {
  args: {
    mode: 'multi',
    label: 'Suggestions',
    cards: [
      {
        kind: 'translation',
        kindLabel: 'Translation to English',
        original: 'Merci pour ta réactivité, je relis le brouillon cet après-midi.',
        suggestion: "Thanks for the quick turnaround — I'll review the draft this afternoon.",
        meta: 'On your device',
        onReplace: fn(),
        onCopy: fn(),
        onRegenerate: fn(),
        onMore: fn(),
        onClose: fn(),
      },
      {
        kind: 'improvement',
        kindLabel: 'Improvement',
        original: 'Thanks for the quick turnaround, I will review the draft this afternoon.',
        suggestion: "Thanks for the quick turnaround. I'll review the draft this afternoon.",
        meta: 'Clearer · shorter',
        onReplace: fn(),
        onCopy: fn(),
        onRegenerate: fn(),
        onMore: fn(),
        onClose: fn(),
      },
    ],
  },
};

export const Empty: Story = {
  args: {
    mode: 'empty',
    title: 'Type something first',
    description: 'Add a sentence to the field and try again.',
  },
};
