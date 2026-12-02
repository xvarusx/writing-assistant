import type { Meta, StoryObj } from '@storybook/react-vite';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from './select.tsx';

const meta = {
  title: 'UI/Select',
  component: Select,
  decorators: [
    (Story) => (
      <div className="w-[200px]">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Select>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  render: () => (
    <Select defaultValue="llama3.2:3b">
      <SelectTrigger aria-label="Model">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="llama3.2:3b">llama3.2:3b</SelectItem>
        <SelectItem value="qwen2.5:7b">qwen2.5:7b</SelectItem>
        <SelectItem value="mistral:7b">mistral:7b</SelectItem>
      </SelectContent>
    </Select>
  ),
};

export const Open: Story = {
  render: () => (
    <Select defaultValue="llama3.2:3b" defaultOpen>
      <SelectTrigger aria-label="Model">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="llama3.2:3b">llama3.2:3b</SelectItem>
        <SelectItem value="qwen2.5:7b">qwen2.5:7b</SelectItem>
        <SelectItem value="mistral:7b">mistral:7b</SelectItem>
      </SelectContent>
    </Select>
  ),
};

export const Disabled: Story = {
  render: () => (
    <Select defaultValue="llama3.2:3b" disabled>
      <SelectTrigger aria-label="Model">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="llama3.2:3b">llama3.2:3b</SelectItem>
      </SelectContent>
    </Select>
  ),
};
