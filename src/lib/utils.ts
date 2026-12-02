import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

/**
 * `text-12` … `text-24` are the numeric entries of our `fontSize` scale. The
 * default merger only knows Tailwind's named sizes, so it mistakes them for
 * text colours and drops them whenever a real colour (`text-translation`)
 * follows. Registering them as font sizes keeps both.
 */
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      'font-size': [{ text: ['11', '12', '13', '14', '16', '20', '24'] }],
    },
  },
});

/** Merge conditional class names and resolve conflicting Tailwind utilities. */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
