import { withThemeByDataAttribute } from '@storybook/addon-themes';
import type { Preview } from '@storybook/react-vite';
import type { ThemePreference } from '../src/lib/shadow-react.tsx';
import { ShadowRoot } from '../src/lib/shadow-react.tsx';

// Test-only: lets Playwright and axe inspect the closed shadow roots.
window.__LW_EXPOSE_SHADOW__ = true;

const preview: Preview = {
  decorators: [
    withThemeByDataAttribute({
      themes: { light: 'light', dark: 'dark' },
      defaultTheme: 'light',
      attributeName: 'data-theme',
    }),
    (Story, context) => {
      const theme = (context.globals.theme as ThemePreference | undefined) ?? 'light';
      return (
        <ShadowRoot theme={theme}>
          <div className="min-h-[120px] bg-background p-6 text-foreground">
            <Story />
          </div>
        </ShadowRoot>
      );
    },
  ],
  parameters: {
    layout: 'fullscreen',
    controls: {
      matchers: {
        color: /(background|color)$/i,
        date: /Date$/i,
      },
    },
    a11y: {
      test: 'error',
    },
    options: {
      storySort: {
        order: ['Foundations', 'UI', 'Extension', 'Screens'],
      },
    },
  },
};

export default preview;
