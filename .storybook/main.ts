import type { StorybookConfig } from '@storybook/react-vite';

const config: StorybookConfig = {
  stories: ['../src/**/*.mdx', '../src/**/*.stories.@(ts|tsx)'],
  addons: ['@storybook/addon-a11y', '@storybook/addon-docs', '@storybook/addon-themes'],
  framework: {
    name: '@storybook/react-vite',
    options: {},
  },
  typescript: {
    reactDocgen: 'react-docgen-typescript',
  },
  /**
   * Radix packages are pre-bundled by Vite's dependency optimizer. Without an
   * explicit dedupe, those chunks can pull in their own React copy, which
   * makes every hook throw "Invalid hook call".
   */
  viteFinal: async (viteConfig) => ({
    ...viteConfig,
    resolve: {
      ...viteConfig.resolve,
      dedupe: ['react', 'react-dom', 'react/jsx-runtime'],
    },
    optimizeDeps: {
      ...viteConfig.optimizeDeps,
      include: ['react', 'react-dom', 'react/jsx-runtime'],
    },
  }),
};

export default config;
