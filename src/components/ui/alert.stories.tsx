import type { Meta, StoryObj } from '@storybook/react-vite';
import { AlertTriangle, Info as InfoIcon } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from './alert.tsx';
import { Button } from './button.tsx';

const meta = {
  title: 'UI/Alert',
  component: Alert,
  decorators: [
    (Story) => (
      <div className="w-[476px]">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Alert>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Destructive: Story = {
  render: () => (
    <Alert variant="destructive">
      <AlertTriangle aria-hidden="true" />
      <AlertTitle>Can&apos;t reach your model</AlertTitle>
      <AlertDescription>Check that Ollama is running, then try again.</AlertDescription>
    </Alert>
  ),
};

export const Info: Story = {
  render: () => (
    <Alert>
      <InfoIcon aria-hidden="true" />
      <AlertTitle>On your device</AlertTitle>
      <AlertDescription>Suggestions are generated locally in your browser.</AlertDescription>
    </Alert>
  ),
};

export const WithAction: Story = {
  render: () => (
    <Alert variant="destructive">
      <AlertTriangle aria-hidden="true" />
      <AlertTitle>Can&apos;t reach your model</AlertTitle>
      <AlertDescription className="flex items-center justify-between gap-3">
        <span>Check that Ollama is running.</span>
        <Button size="sm" variant="outline">
          Retry
        </Button>
      </AlertDescription>
    </Alert>
  ),
};
