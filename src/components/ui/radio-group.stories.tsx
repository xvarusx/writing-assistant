import type { Meta, StoryObj } from '@storybook/react-vite';
import { RadioGroup, RadioGroupItem } from './radio-group.tsx';
import { Label } from './label.tsx';

const meta = {
  title: 'UI/Radio Group',
  component: RadioGroup,
} satisfies Meta<typeof RadioGroup>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Selected: Story = {
  render: () => (
    <RadioGroup defaultValue="auto" aria-label="Model choice">
      <div className="flex items-center gap-2">
        <RadioGroupItem value="auto" id="auto" />
        <Label htmlFor="auto">Auto</Label>
      </div>
      <div className="flex items-center gap-2">
        <RadioGroupItem value="local" id="local" />
        <Label htmlFor="local">Local only</Label>
      </div>
    </RadioGroup>
  ),
};

export const Unselected: Story = {
  render: () => (
    <RadioGroup aria-label="Model choice">
      <div className="flex items-center gap-2">
        <RadioGroupItem value="auto" id="auto-2" />
        <Label htmlFor="auto-2">Auto</Label>
      </div>
    </RadioGroup>
  ),
};

export const Disabled: Story = {
  render: () => (
    <RadioGroup defaultValue="auto" aria-label="Model choice">
      <div className="flex items-center gap-2">
        <RadioGroupItem value="auto" id="auto-3" disabled />
        <Label htmlFor="auto-3">Auto</Label>
      </div>
    </RadioGroup>
  ),
};
