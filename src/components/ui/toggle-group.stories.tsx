import type { Meta, StoryObj } from '@storybook/react-vite';
import { ToggleGroup, ToggleGroupItem } from './toggle-group.tsx';

const meta = {
  title: 'UI/Toggle Group',
  decorators: [
    (Story) => (
      <div className="w-[260px]">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof ToggleGroup>;

export default meta;
type Story = StoryObj<typeof meta>;

const options = ['Auto', 'Local', 'Cloud'];

export const Active: Story = {
  render: () => (
    <ToggleGroup type="single" defaultValue="Auto" aria-label="Processing mode">
      {options.map((option) => (
        <ToggleGroupItem key={option} value={option}>
          {option}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  ),
};

export const Inactive: Story = {
  render: () => (
    <ToggleGroup type="single" aria-label="Processing mode">
      {options.map((option) => (
        <ToggleGroupItem key={option} value={option}>
          {option}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  ),
};

export const Multiple: Story = {
  render: () => (
    <ToggleGroup type="multiple" defaultValue={['Auto', 'Local']} aria-label="Processing mode">
      {options.map((option) => (
        <ToggleGroupItem key={option} value={option}>
          {option}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  ),
};
