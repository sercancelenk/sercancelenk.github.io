// Theme registry.
//
// Add a theme: create src/styles/themes/<id>.css that sets every colour token (see tokens.css)
// under `[data-theme='<id>'] { ... }` and nothing else (no :root, no media queries), then add one
// line to `themes` below. No component changes. Theme files are bundled automatically, in an order
// you should not rely on; scoping every file to its own [data-theme] is what keeps that safe.
//
// Change the default: edit `defaultTheme`. Every page is rendered with data-theme="<defaultTheme>",
// so first-time visitors and visitors without JavaScript get it regardless of their OS setting;
// a theme picked with the switcher is stored in localStorage and wins on later visits.
import.meta.glob('./styles/themes/*.css', { eager: true });

export interface Theme {
  id: string;
  label: string;
  /** Sets the CSS color-scheme (form controls, scrollbars) while this theme is active. */
  colorScheme: 'light' | 'dark';
}

export const themes: Theme[] = [
  { id: 'light', label: 'Light', colorScheme: 'light' },
  { id: 'dark', label: 'Dark', colorScheme: 'dark' },
];

export const defaultTheme: Theme['id'] = 'dark';

const fallback = themes.find((t) => t.id === defaultTheme);
if (!fallback) throw new Error(`src/themes.ts: defaultTheme "${defaultTheme}" is not in the registry.`);
export const defaultThemeEntry: Theme = fallback;
