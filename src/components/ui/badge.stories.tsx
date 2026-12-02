import type { Meta, StoryObj } from '@storybook/react-vite';
import { Sparkles } from 'lucide-react';
import { Badge } from './badge.tsx';

const meta = {
  title: 'UI/Badge',
  component: Badge,
  args: {
    children: 'Translation',
    variant: 'translation',
  },
  argTypes: {
    variant: {
      control: 'select',
      options: [
        'translation',
        'improvement',
        'generation',
        'destructive',
        'success',
        'muted',
        'outline',
        'default',
      ],
    },
  },
} satisfies Meta<typeof Badge>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Translation: Story = {};

export const Improvement: Story = {
  args: { variant: 'improvement', children: 'Improvement' },
};

export const Generation: Story = {
  args: { variant: 'generation', children: 'Generate' },
};

export const Destructive: Story = {
  args: { variant: 'destructive', children: '3 issues' },
};

export const Success: Story = {
  args: { variant: 'success', children: 'Connected' },
};

export const Muted: Story = {
  args: { variant: 'muted', children: 'Whole field' },
};

export const Outline: Story = {
  args: { variant: 'outline', children: 'Outline' },
};

export const WithIcon: Story = {
  args: {
    variant: 'generation',
    children: (
      <>
        <Sparkles aria-hidden="true" />
        Generate
      </>
    ),
  },
};

export const LongLabel: Story = {
  args: {
    variant: 'translation',
    children: 'Translation to English',
    className: 'max-w-[180px]',
  },
};

export const AllVariants: Story = {
  render: () => (
    <div className="flex flex-wrap items-center gap-2">
      <Badge variant="translation">Translation</Badge>
      <Badge variant="improvement">Improvement</Badge>
      <Badge variant="generation">Generate</Badge>
      <Badge variant="destructive">3 issues</Badge>
      <Badge variant="success">Connected</Badge>
      <Badge variant="muted">Whole field</Badge>
      <Badge variant="outline">Outline</Badge>
    </div>
  ),
};
