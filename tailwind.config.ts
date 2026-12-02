import type { Config } from 'tailwindcss';
import animate from 'tailwindcss-animate';

const rgb = (token: string) => `rgb(var(--${token}) / <alpha-value>)`;

export default {
  darkMode: ['selector', '[data-theme="dark"]'],
  content: [
    './popup.html',
    './options.html',
    './src/**/*.{ts,tsx,mdx}',
    './.storybook/**/*.{ts,tsx}',
  ],
  theme: {
    extend: {
      colors: {
        border: rgb('border'),
        input: rgb('input'),
        ring: rgb('ring'),
        background: rgb('background'),
        foreground: rgb('foreground'),
        primary: {
          DEFAULT: rgb('primary'),
          foreground: rgb('primary-foreground'),
        },
        secondary: {
          DEFAULT: rgb('secondary'),
          foreground: rgb('secondary-foreground'),
        },
        destructive: {
          DEFAULT: rgb('destructive'),
          foreground: rgb('destructive-foreground'),
          bg: 'var(--destructive-bg)',
        },
        muted: {
          DEFAULT: rgb('muted'),
          foreground: rgb('muted-foreground'),
        },
        accent: {
          DEFAULT: rgb('accent'),
          foreground: rgb('accent-foreground'),
        },
        popover: {
          DEFAULT: rgb('popover'),
          foreground: rgb('popover-foreground'),
        },
        card: {
          DEFAULT: rgb('card'),
          foreground: rgb('card-foreground'),
        },
        translation: {
          DEFAULT: rgb('translation'),
          bg: 'var(--translation-bg)',
        },
        improvement: {
          DEFAULT: rgb('improvement'),
          bg: 'var(--improvement-bg)',
        },
        generation: {
          DEFAULT: rgb('generation'),
          bg: 'var(--generation-bg)',
        },
        success: {
          DEFAULT: rgb('success'),
          bg: 'var(--success-bg)',
        },
        warning: {
          DEFAULT: rgb('warning'),
          bg: 'var(--warning-bg)',
        },
      },
      borderRadius: {
        sm: 'var(--radius-sm)',
        md: 'var(--radius-md)',
        lg: 'var(--radius-lg)',
        full: 'var(--radius-full)',
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'sans-serif'],
        mono: ['Fira Mono', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      fontSize: {
        11: ['11px', { lineHeight: '1.2' }],
        12: ['12px', { lineHeight: '1.4' }],
        13: ['13px', { lineHeight: '1.5' }],
        14: ['14px', { lineHeight: '1.5' }],
        16: ['16px', { lineHeight: '1.5' }],
        20: ['20px', { lineHeight: '1.4' }],
        24: ['24px', { lineHeight: '1.2' }],
        xs: ['12px', { lineHeight: '1.4' }],
        sm: ['13px', { lineHeight: '1.5' }],
        base: ['14px', { lineHeight: '1.5' }],
        lg: ['16px', { lineHeight: '1.5' }],
        xl: ['20px', { lineHeight: '1.4' }],
        '2xl': ['24px', { lineHeight: '1.2' }],
      },
      lineHeight: {
        tight: '1.2',
        normal: '1.4',
        relaxed: '1.5',
        loose: '1.6',
      },
      spacing: {
        1: 'var(--space-1)',
        2: 'var(--space-2)',
        3: 'var(--space-3)',
        4: 'var(--space-4)',
        5: 'var(--space-5)',
        6: 'var(--space-6)',
        8: 'var(--space-8)',
        10: 'var(--space-10)',
        12: 'var(--space-12)',
        16: 'var(--space-16)',
      },
      ringWidth: {
        focus: 'var(--focus-ring-width)',
      },
      ringOffsetWidth: {
        focus: '2px',
      },
      transitionDuration: {
        DEFAULT: '150ms',
      },
    },
  },
  plugins: [animate],
} satisfies Config;
