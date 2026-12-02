import type { Meta, StoryObj } from '@storybook/react-vite';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from './card.tsx';
import { Button } from './button.tsx';
import { FieldBadge } from '../extension/field-badge.tsx';

const meta = {
  title: 'UI/Card',
  component: Card,
  decorators: [
    (Story) => (
      <div className="w-[202px]">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Card>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  render: () => (
    <Card>
      <CardHeader>
        <CardTitle>Local model</CardTitle>
        <CardDescription>Runs on your device. Nothing leaves the browser.</CardDescription>
      </CardHeader>
    </Card>
  ),
};

export const WithStatus: Story = {
  render: () => (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <CardTitle>Local model</CardTitle>
          <FieldBadge tone="success">Connected</FieldBadge>
        </div>
        <CardDescription>llama3.2:3b · 2.1 GB</CardDescription>
      </CardHeader>
      <CardContent>
        <p className="text-12 leading-normal text-muted-foreground">
          Ready for translation and rewriting.
        </p>
      </CardContent>
      <CardFooter>
        <Button size="sm" variant="outline">
          Manage
        </Button>
      </CardFooter>
    </Card>
  ),
};

export const LongText: Story = {
  render: () => (
    <Card>
      <CardHeader>
        <CardTitle>A title that is long enough to wrap across two lines</CardTitle>
        <CardDescription>
          A description that also wraps because it keeps going for a little while longer than the
          card width allows.
        </CardDescription>
      </CardHeader>
    </Card>
  ),
};
