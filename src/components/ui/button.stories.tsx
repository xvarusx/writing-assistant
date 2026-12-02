import type { Meta, StoryObj } from '@storybook/react-vite';
import { MoreHorizontal, Plus } from 'lucide-react';
import { expect, fn, userEvent, waitFor } from 'storybook/test';
import { Button } from './button.tsx';

const meta = {
  title: 'UI/Button',
  component: Button,
  args: {
    children: 'Replace',
    variant: 'default',
    size: 'default',
    disabled: false,
    loading: false,
  },
  argTypes: {
    variant: {
      control: 'select',
      options: ['default', 'secondary', 'outline', 'ghost', 'destructive', 'link'],
    },
    size: {
      control: 'select',
      options: ['default', 'sm', 'xs', 'lg', 'icon', 'icon-sm', 'icon-xs'],
    },
  },
} satisfies Meta<typeof Button>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Primary: Story = {
  args: { onClick: fn() },
  play: async ({ args }) => {
    const button = await waitFor(() => {
      const root = window.__LW_SHADOW_ROOTS__?.at(-1);
      const element = root?.querySelector('button');
      if (!element) {
        throw new Error('Button not found in shadow root');
      }
      return element;
    });
    await userEvent.click(button);
    await expect(args.onClick).toHaveBeenCalledTimes(1);
  },
};

export const Secondary: Story = {
  args: { variant: 'secondary', children: 'Try again' },
};

export const Outline: Story = {
  args: { variant: 'outline', children: 'Dismiss' },
};

export const Ghost: Story = {
  args: { variant: 'ghost', children: 'Ignore' },
};

export const Destructive: Story = {
  args: { variant: 'destructive', children: 'Delete' },
};

export const Small: Story = {
  args: { size: 'sm', children: 'Small' },
};

export const Icon: Story = {
  args: { size: 'icon', children: <Plus aria-hidden="true" />, 'aria-label': 'Add' },
};

export const IconSmall: Story = {
  args: {
    size: 'icon-sm',
    variant: 'ghost',
    children: <MoreHorizontal aria-hidden="true" />,
    'aria-label': 'More actions',
  },
};

export const Disabled: Story = {
  args: { disabled: true, children: 'Disabled' },
};

export const Loading: Story = {
  args: { loading: true, children: 'Thinking…' },
};

export const LongLabel: Story = {
  args: {
    children: 'Replace the selected text with this translation',
    className: 'max-w-[280px]',
  },
};

export const AllVariants: Story = {
  render: () => (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <Button>Replace</Button>
        <Button variant="secondary">Try again</Button>
        <Button variant="outline">Dismiss</Button>
        <Button variant="ghost">Ignore</Button>
        <Button variant="destructive">Delete</Button>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button size="sm">Small</Button>
        <Button size="sm" variant="outline">
          Copy
        </Button>
        <Button size="sm" variant="ghost">
          Regenerate
        </Button>
        <Button size="icon" aria-label="Add">
          <Plus aria-hidden="true" />
        </Button>
        <Button size="icon-sm" variant="ghost" aria-label="More actions">
          <MoreHorizontal aria-hidden="true" />
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button disabled>Off</Button>
        <Button loading>Thinking…</Button>
      </div>
    </div>
  ),
};
