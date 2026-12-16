# Design System: Job Search OS (UI/UX Pro Max)

## Aesthetic Direction
- **Style:** Precision Dark Command Center (Linear / Vercel-inspired) with full Light Mode toggle
- **Default Mode:** Dark (`.dark` on `<html>`), persisted in `localStorage`
- **Density:** High-density Precision SaaS (`tabular-nums` on all numeric KPIs, scores, and counts)

## Color Tokens (HSL CSS Variables)
- **Dark Mode (`.dark`)**:
  - Background: `240 10% 4%` (`#09090B`)
  - Card / Surface: `240 10% 7%` (`#101014`)
  - Elevated / Muted: `240 6% 12%` (`#1D1D22`)
  - Border: `240 6% 18%` (`#2B2B33`)
  - Foreground: `0 0% 96%` (`#F5F5F7`)
  - Muted Foreground: `240 5% 62%` (`#9999A6`)
- **Light Mode (`:root`)**:
  - Background: `210 20% 98%` (`#F8FAFC`)
  - Card / Surface: `0 0% 100%` (`#FFFFFF`)
  - Elevated / Muted: `220 14% 94%` (`#ECEFF4`)
  - Border: `220 13% 86%` (`#D5DBE5`)
  - Foreground: `222 47% 11%` (`#0F172A`)
  - Muted Foreground: `215 16% 45%` (`#606F85`)
- **Brand & Semantic Accents**:
  - Primary Accent: Electric Indigo (`239 84% 67%` in Dark / `239 74% 58%` in Light)
  - Success (Qualified / Interview / Sent): Emerald (`#10B981`)
  - Warning (Pending Approval / Unknown Qs): Amber (`#F59E0B`)
  - Danger (Failed / Dead-Letter / Rejected): Rose (`#F43F5E`)

## Typography
- **UI Sans:** `Plus Jakarta Sans` (weights 400, 500, 600, 700)
- **Mono (Scores, URLs, Task IDs):** `JetBrains Mono` (weights 400, 500, 600)

## UI/UX Pro Max Pre-Delivery Rules
- Zero emojis as icons — use Lucide SVG icons exclusively.
- `cursor-pointer` and 150–200ms hover transitions on all interactive elements.
- Visible focus rings (`focus-visible:ring-2 focus-visible:ring-primary`).
- Respect `prefers-reduced-motion`.
- Slide-over Drawers (`Esc` to close), Toast notifications, Skeleton loaders, Rich Empty States, and `Cmd/Ctrl+K` Command Palette.
