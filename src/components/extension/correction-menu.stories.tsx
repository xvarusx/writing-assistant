import * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { CorrectionMenu } from './correction-menu.tsx';

const meta = {
  title: 'Extension/Correction Menu',
  component: CorrectionMenu,
  args: {
    title: 'Spelling · 1 of 3',
    corrections: [
      { value: 'the', hint: '↵' },
      { value: 'they', hint: '' },
      { value: 'then', hint: '' },
    ],
    activeIndex: 0,
    onSelect: fn(),
    onClose: fn(),
    onAddToDictionary: fn(),
  },
} satisfies Meta<typeof CorrectionMenu>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/**
 * Controlled usage as the content script drives it: the owner holds
 * `activeIndex`, so arrow keys and hover can move the selection.
 */
export const Interactive: Story = {
  render: function Render(args) {
    const [activeIndex, setActiveIndex] = React.useState(0);
    return (
      <CorrectionMenu
        {...args}
        activeIndex={activeIndex}
        onActiveIndexChange={setActiveIndex}
      />
    );
  },
};

export const SecondActive: Story = {
  args: { activeIndex: 1 },
};

export const WithHints: Story = {
  args: {
    title: 'Spelling · 2 of 4',
    corrections: [
      { value: 'their', hint: '1' },
      { value: 'there', hint: '2' },
      { value: 'they’re', hint: '3' },
      { value: 'theirs', hint: '4' },
    ],
    activeIndex: 2,
  },
};

export const LongList: Story = {
  args: {
    title: 'Spelling · 1 of 8',
    corrections: [
      { value: 'the' },
      { value: 'they' },
      { value: 'then' },
      { value: 'them' },
      { value: 'there' },
      { value: 'these' },
      { value: 'theme' },
      { value: 'theory' },
    ],
  },
};

export const LongValue: Story = {
  args: {
    title: 'Spelling · 1 of 2',
    corrections: [
      { value: 'an extraordinarily long replacement that should truncate', hint: '↵' },
      { value: 'shorter' },
    ],
  },
};
