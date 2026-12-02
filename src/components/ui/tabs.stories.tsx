import type { Meta, StoryObj } from '@storybook/react-vite';
import { Tabs, TabsContent, TabsList, TabsTrigger } from './tabs.tsx';

const meta = {
  title: 'UI/Tabs',
  component: Tabs,
  decorators: [
    (Story) => (
      <div className="w-[440px]">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Tabs>;

export default meta;
type Story = StoryObj<typeof meta>;

const tabs = ['General', 'Model', 'Sites', 'Dictionary'];

export const Active: Story = {
  render: () => (
    <Tabs defaultValue="General">
      <TabsList aria-label="Settings sections">
        {tabs.map((tab) => (
          <TabsTrigger key={tab} value={tab}>
            {tab}
          </TabsTrigger>
        ))}
      </TabsList>
      <TabsContent value="General">General settings</TabsContent>
    </Tabs>
  ),
};

export const SecondActive: Story = {
  render: () => (
    <Tabs defaultValue="Model">
      <TabsList aria-label="Settings sections">
        {tabs.map((tab) => (
          <TabsTrigger key={tab} value={tab}>
            {tab}
          </TabsTrigger>
        ))}
      </TabsList>
      <TabsContent value="Model">Model settings</TabsContent>
    </Tabs>
  ),
};
