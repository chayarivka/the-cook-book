# Design — Olive & Cocoa
Brand: THE COOK BOOK (three words); slogan “לכל מתכון יש סיפור”. Preliminary logo concept: open book and olive branches, antique gold on deep olive. Final logo polish later.

Palette: chocolate #3D2418, deep olive #454C32, sage #879174, antique gold #C3A477, beige #E8D9C4, cream #FBF7EF. Central design tokens/CSS variables. Warm luxury culinary editorial aesthetic, elegant typography, consistent spacing and icons, restrained animation. Hebrew RTL, responsive and accessible, food-only imagery without people. Use properly licensed images or user uploads. Cream header with olive logo and navigation, underlined active link and olive footer; landing chocolate/olive; catalog, forms and shopping lists light cream/beige with sage accents. Buttons olive, gold dividers. Use Angular Material selectively for functional controls without overriding visual identity.

Recipe detail: light sage editorial background with chocolate accents, wide food image, title and metadata, cream notebook-style ingredients card with horizontal ruled lines, margin line, binding holes, subtle shadow and olive motif; readable text and serving control. Instructions in separate column with numbered gold steps, stack on narrow screens. Favorite, edit/delete, shopping and PDF actions. Notebook effect implemented with CSS, not a static background image. Shared recipe cards, buttons, form controls, dialogs, loading/empty/error/success states. Confirm deletion. PDF reflects brand and readable Hebrew. Final polish after functional implementation; minor design changes allowed with approval. Additional imagery and final logo artwork remain to be selected.

## Shared UI foundations (T10)

- Use the semantic variables in `frontend/src/styles/tokens.css` for ink, paper,
  actions and focus. Spacing starts at 0.25rem, with a 1rem standard gap,
  3rem controls and fluid gutters. Reserve gold for decorative details.
  Chocolate and olive on cream are suitable for body text. Sage on white
  is used for field borders. Errors use dark red (#902D20) and explanatory text.
- Heebo (400/700) is the body face. Frank Ruhl Libre (700) is for headings.
  Georgia with serif fallback is for the English wordmark. The Hebrew and Latin
  WOFF2 subsets are hosted in `frontend/public/fonts` with their original SIL OFL
  1.1 licenses, from @fontsource/heebo and @fontsource/frank-ruhl-libre 5.3.1.
  Preserve the license files when updating assets. The existing book mark is
  shared via `public/book.svg`.
- Tailwind 4 runs through PostCSS. Import utilities only, without Preflight.
  Use utilities for arrangement and responsive visibility, shared CSS for
  appearance and Material overrides for buttons and progress indicators.
  Use matButton on native buttons for actions and on anchors for navigation.
  Preserve native labels, disabled states and visible keyboard focus.
- AccountSheet projects the existing form or signed-in content into a common
  cover and paper layout. At 48rem the cover moves beside the content.
  Use UiState for loading, empty, success and error messages. Include meaningful
  Hebrew text for every state. Keep specific field errors next to the input,
  linked by aria-describedby. Keep email and password input direction LTR.

## T29 · Keyboard and mobile polish

- Align saved lists to the top. Keep the cream notebook and gold edge. Isolate the date and time together left-to-right within Hebrew metadata.
- Keep the shared 3rem minimum control size. On narrow screens, give manual entry a full row and pair secondary actions in RTL order.
- On panel cancellation, restore focus to the initiating action, including the original quantity row. Escape cancels rename. Associate visible list-name errors with the field.
- Keep recipe details on light sage. Use the olive primary action for PDF download and a cream secondary action for printing. Announce preparation, readiness and image or export failures in the same live region.

## The Personal Cookbook

Center “המטבח שלי”, its subtitle and the add action beside a softly rounded square kitchen image on the page background. Frame the book mark with gold rules. Keep the Favorites heading distinct. Use native category radios styled as tabs, a visible sort control and a disclosure that summarizes active food and time filters.

Shared cards use 4:3 catalog images and 4:5 dashboard portraits, a framed book mark for missing photos, an overlaid favorite control, centered type and bottom-aligned metadata on ivory paper. The catalog uses four columns from 76rem, three from 64rem, two from 40rem and one below. Keep 48px touch targets.

The landing page pairs the kitchen with the introduction, an open notebook with cookbook benefits and baking ingredients with the closing story. Serve the [approved WebPs](../frontend/public/images/landing/LICENSES.md) locally.
