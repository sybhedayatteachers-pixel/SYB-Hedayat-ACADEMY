# SYB Hedayat Academy Desk - project rules

## Styling: Tailwind CSS v4 only

- Style everything with **Tailwind CSS v4 utility classes**. This includes new pages, components, and one-off tweaks.
- **No custom CSS.** Do not add classes, selectors, or rules to `src/style.css` or any other stylesheet, and do not create new stylesheets.
- `src/style.css` may only contain: the Google Fonts import, `@import "tailwindcss"`, the `@theme` design tokens, and a minimal `@layer base` (e.g. a body default). Component/element styling belongs in JSX classNames.
- Prefer the theme tokens defined in `@theme` over hard-coded hex values:
  `bg-brand`, `bg-brand-2`, `bg-mint`, `border-line`, `text-muted`, `text-ink`, `bg-pale`, `text-gold`, `text-danger`, `font-display`.
- Use built-in utilities and variants instead of hand-written CSS: `hover:`, `focus:`, `disabled:`, `sm:`, `md:`, `max-[650px]:`, etc.
- Avoid arbitrary values (`text-[13px]`, `bg-[#123456]`) when a token or standard utility already covers the need.
- Inline `style` is only allowed for values that must be computed at runtime (e.g. dynamic widths or data-driven colors).
- The sign-in page (`function LoginScreen` in `src/main.jsx`) is the reference implementation of this style.
