import type { Meta, StoryObj } from '@storybook/react-vite';
import { Switch } from './switch.tsx';
import { Label } from './label.tsx';

const meta = {
  title: 'UI/Switch',
  component: Switch,
  decorators: [
    (Story) => (
      <div className="flex items-center gap-2">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Switch>;

export default meta;
type Story = StoryObj<typeof meta>;

export const On: Story = { args: { defaultChecked: true } };
export const Off: Story = {};
export const Disabled: Story = { args: { disabled: true } };
export const DisabledOn: Story = { args: { defaultChecked: true, disabled: true } };

export const WithLabel: Story = {
  render: (args) => (
    <div className="flex w-[230px] items-center justify-between">
      <Label htmlFor="spelling">Spelling</Label>
      <Switch id="spelling" {...args} defaultChecked />
    </div>
  ),
};
