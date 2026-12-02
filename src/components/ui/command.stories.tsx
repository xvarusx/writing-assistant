import type { Meta, StoryObj } from '@storybook/react-vite';
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from './command.tsx';

const meta = {
  title: 'UI/Command',
  component: Command,
  decorators: [
    (Story) => (
      <div className="w-[360px] rounded-lg border border-border">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Command>;

export default meta;
type Story = StoryObj<typeof meta>;

function CommandBody() {
  return (
    <>
      <CommandInput placeholder="Search actions…" aria-label="Search actions" />
      <CommandList>
        <CommandEmpty>No results.</CommandEmpty>
        <CommandGroup heading="Suggestions">
          <CommandItem>
            Replace
            <CommandShortcut>↵</CommandShortcut>
          </CommandItem>
          <CommandItem>
            Copy
            <CommandShortcut>⌘C</CommandShortcut>
          </CommandItem>
          <CommandItem>
            Regenerate
            <CommandShortcut>⌘R</CommandShortcut>
          </CommandItem>
        </CommandGroup>
        <CommandSeparator />
        <CommandGroup heading="More actions">
          <CommandItem>Fix spelling</CommandItem>
          <CommandItem>Draft email</CommandItem>
        </CommandGroup>
      </CommandList>
    </>
  );
}

export const Filtering: Story = {
  render: () => (
    <Command>
      <CommandBody />
    </Command>
  ),
};

export const Empty: Story = {
  render: () => (
    <Command>
      <CommandInput placeholder="Search actions…" aria-label="Search actions" value="zzzz" />
      <CommandList>
        <CommandEmpty>No results.</CommandEmpty>
      </CommandList>
    </Command>
  ),
};

export const InDialog: Story = {
  render: () => (
    <CommandDialog open>
      <CommandBody />
    </CommandDialog>
  ),
};
