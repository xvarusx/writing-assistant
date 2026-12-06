import type { Meta, StoryObj } from '@storybook/react-vite';

const meta = {
  title: 'Foundations/Color Palette',
  parameters: {
    layout: 'fullscreen',
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const semantic = [
  ['background', 'Background'],
  ['foreground', 'Foreground'],
  ['card', 'Card'],
  ['card-foreground', 'Card foreground'],
  ['popover', 'Popover'],
  ['popover-foreground', 'Popover foreground'],
  ['primary', 'Primary'],
  ['primary-foreground', 'Primary foreground'],
  ['secondary', 'Secondary'],
  ['secondary-foreground', 'Secondary foreground'],
  ['muted', 'Muted'],
  ['muted-foreground', 'Muted foreground'],
  ['accent', 'Accent'],
  ['accent-foreground', 'Accent foreground'],
  ['destructive', 'Destructive'],
  ['destructive-foreground', 'Destructive foreground'],
  ['border', 'Border'],
  ['input', 'Input'],
  ['ring', 'Ring'],
] as const;

const features = [
  ['translation', 'Translation'],
  ['improvement', 'Improvement'],
  ['generation', 'Generation'],
  ['success', 'Success'],
  ['warning', 'Warning'],
] as const;

const tints = [
  ['translation-bg', 'Translation tint'],
  ['improvement-bg', 'Improvement tint'],
  ['generation-bg', 'Generation tint'],
  ['destructive-bg', 'Destructive tint'],
  ['success-bg', 'Success tint'],
  ['warning-bg', 'Warning tint'],
] as const;

function Swatch({ token, label, color }: { token: string; label: string; color: string }) {
  return (
    <div className="space-y-2">
      <div className="h-16 rounded-md border border-border" style={{ background: color }} />
      <div className="text-12 font-medium text-foreground">{label}</div>
      <div className="font-mono text-11 text-muted-foreground">--{token}</div>
    </div>
  );
}

export const Semantic: Story = {
  render: () => (
    <div className="space-y-8">
      <section className="space-y-4">
        <h2 className="text-16 font-semibold text-foreground">Semantic colours</h2>
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          {semantic.map(([token, label]) => (
            <Swatch key={token} token={token} label={label} color={`rgb(var(--${token}))`} />
          ))}
        </div>
      </section>
      <section className="space-y-4">
        <h2 className="text-16 font-semibold text-foreground">Feature colours</h2>
        <div className="grid grid-cols-2 gap-4 md:grid-cols-5">
          {features.map(([token, label]) => (
            <Swatch key={token} token={token} label={label} color={`rgb(var(--${token}))`} />
          ))}
        </div>
      </section>
      <section className="space-y-4">
        <h2 className="text-16 font-semibold text-foreground">Feature tints</h2>
        <div className="grid grid-cols-2 gap-4 md:grid-cols-6">
          {tints.map(([token, label]) => (
            <Swatch key={token} token={token} label={label} color={`var(--${token})`} />
          ))}
        </div>
      </section>
    </div>
  ),
};

const sizes = [
  ['24', '24 / 1.2', 'Display', 'text-24'],
  ['20', '20 / 1.4', 'Heading', 'text-20'],
  ['16', '16 / 1.5', 'Subheading', 'text-16'],
  ['14', '14 / 1.5', 'Base', 'text-14'],
  ['13', '13 / 1.5', 'Body', 'text-13'],
  ['12', '12 / 1.4', 'Caption', 'text-12'],
  ['11', '11 / 1.2', 'Mono caption', 'text-11'],
] as const;

const spaces = [
  ['1', '4px'],
  ['2', '8px'],
  ['3', '12px'],
  ['4', '16px'],
  ['5', '20px'],
  ['6', '24px'],
  ['8', '32px'],
  ['10', '40px'],
  ['12', '48px'],
  ['16', '64px'],
] as const;

const radii = [
  ['sm', '6px'],
  ['md', '8px'],
  ['lg', '10px'],
] as const;

export const TypographyAndSpacing: Story = {
  render: () => (
    <div className="space-y-10">
      <section className="space-y-4">
        <h2 className="text-16 font-semibold text-foreground">Type scale</h2>
        <div className="space-y-3">
          {sizes.map(([size, meta, label, className]) => (
            <div key={size} className="flex items-baseline gap-4 border-b border-border pb-3">
              <span className="w-24 shrink-0 font-mono text-11 text-muted-foreground">{meta}</span>
              <span className={`${className} text-foreground`}>{label} — The quick brown fox</span>
            </div>
          ))}
        </div>
      </section>
      <section className="space-y-4">
        <h2 className="text-16 font-semibold text-foreground">Spacing scale</h2>
        <div className="space-y-2">
          {spaces.map(([step, px]) => (
            <div key={step} className="flex items-center gap-3">
              <span className="w-10 shrink-0 font-mono text-11 text-muted-foreground">{step}</span>
              <span className="w-12 shrink-0 text-12 text-muted-foreground">{px}</span>
              <span
                className="h-3 rounded-sm bg-primary"
                style={{ width: `var(--space-${step})` }}
              />
            </div>
          ))}
        </div>
      </section>
      <section className="space-y-4">
        <h2 className="text-16 font-semibold text-foreground">Radius</h2>
        <div className="flex items-end gap-4">
          {radii.map(([token, px]) => (
            <div key={token} className="space-y-2 text-center">
              <div
                className="h-16 w-24 border border-border bg-muted"
                style={{ borderRadius: `var(--radius-${token})` }}
              />
              <div className="text-12 text-foreground">{token}</div>
              <div className="font-mono text-11 text-muted-foreground">{px}</div>
            </div>
          ))}
        </div>
      </section>
    </div>
  ),
};
