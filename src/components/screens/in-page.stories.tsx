import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { InPage } from './in-page.tsx';

const meta = {
  title: 'Screens/In Page',
  component: InPage,
  decorators: [
    (Story) => (
      <div className="p-6">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof InPage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Spelling: Story = {
  args: {
    segments: [
      { text: 'Thanks for the quick turnaround, I will ' },
      { text: 'review', mark: 'spelling', strong: true },
      { text: ' the draft this afternoon.' },
    ],
    badges: [
      { tone: 'destructive', label: '2 issues' },
      { tone: 'translation', label: '1 suggestion' },
    ],
    chip: true,
    onChip: fn(),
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

export const Translation: Story = {
  args: {
    segments: [
      {
        text: 'Merci pour ta réactivité, je relis le brouillon cet après-midi.',
        mark: 'translation',
        strong: true,
      },
    ],
    badges: [
      { tone: 'translation', label: 'Translation' },
      { tone: 'translation', label: '1 suggestion' },
    ],
    chip: true,
    onChip: fn(),
  },
};

export const Improvement: Story = {
  args: {
    segments: [
      { text: 'Thanks for the quick turnaround, I will ' },
      { text: 'review', mark: 'improvement', strong: true },
      { text: ' the draft this afternoon.' },
    ],
    badges: [{ tone: 'improvement', label: 'Improvement' }],
    chip: true,
    onChip: fn(),
  },
};

export const Hook: Story = {
  args: {
    segments: [
      { text: 'Type ' },
      { text: ':::', mark: 'improvement', strong: true },
      { text: ' to generate text →' },
    ],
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

export const Mixed: Story = {
  args: {
    segments: [
      { text: 'Thanks for the quick turnaround. ' },
      { text: 'I will review', mark: 'spelling', strong: true },
      { text: ' the draft this afternoon. ' },
      { text: 'Merci pour ta réactivité.', mark: 'translation', strong: true },
    ],
    badges: [
      { tone: 'destructive', label: '1 spelling' },
      { tone: 'translation', label: 'Translation' },
      { tone: 'translation', label: '2 suggestions' },
    ],
    chip: true,
    onChip: fn(),
  },
};
