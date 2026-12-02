import { useEffect } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { Toaster, toast } from './sonner.tsx';

const meta = {
  title: 'UI/Toast',
  component: Toaster,
} satisfies Meta<typeof Toaster>;

export default meta;
type Story = StoryObj<typeof meta>;

function ToastDemo({ kind }: { kind: 'success' | 'error' | 'action' }) {
  useEffect(() => {
    const id = setTimeout(() => {
      if (kind === 'success') {
        toast.success('Replaced');
      } else if (kind === 'error') {
        toast.error("Can't reach your model");
      } else {
        toast('Replaced', {
          description: 'The selected text was replaced.',
          action: { label: 'Undo', onClick: () => undefined },
        });
      }
    }, 50);

    return () => {
      clearTimeout(id);
      toast.dismiss();
    };
  }, [kind]);

  return <Toaster />;
}

export const Success: Story = { render: () => <ToastDemo kind="success" /> };
export const Error: Story = { render: () => <ToastDemo kind="error" /> };
export const WithAction: Story = { render: () => <ToastDemo kind="action" /> };
