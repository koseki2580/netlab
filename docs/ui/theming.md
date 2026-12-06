# Theming

> **Status**: ✅ Implemented

## Overview

NetlabApp ships with a built-in dark theme. The theming system lets you customize color tokens so the component blends seamlessly into a host page's design — for example, a light-mode documentation site.

Theming is implemented via **CSS custom properties (CSS variables)**:

- `NetlabApp` accepts an optional `theme` prop that is converted to CSS variables and injected on the outermost container `div`.
- Host pages can also override these variables via their own CSS stylesheets — no JavaScript required.
- Two preset themes are exported: `NETLAB_DARK_THEME` (default) and `NETLAB_LIGHT_THEME`.

---

## Surfaces

netlab ships **two distinct visual surfaces**. Each has its own token
vocabulary, its own rules, and a fixed list of components that may use it.
Mixing them is a design bug — review will reject it.

### terminal-surface · the simulator

The simulator is an **analytical workspace**. Information density wins; visual
hierarchy comes from typography and color, never from depth or motion.

| Rule            | Value                                |
| --------------- | ------------------------------------ |
| Background      | `--netlab-bg-primary`, flat          |
| Radius          | 4–8 px (hardcoded — no radius scale) |
| Shadow          | none                                 |
| Backdrop filter | **forbidden**                        |
| Type            | monospace primary                    |
| Transition      | 120 ms · single axis                 |

Components: `Simulator`, `NetlabCanvas`, `CommandBar`, `StatusLine`, `NavRail`,
`NodeDetailPanel`, `Timeline`, `LegendPanel`, `LineageBanner`.

### learning-surface · the onboarding layer

The learning surface is **a teacher**. It introduces, summarizes, and points to
the next thing. Hierarchy uses depth (one shadow, one glass) and larger radii so
beginners can scan by silhouette.

| Rule       | Value                                                                 |
| ---------- | --------------------------------------------------------------------- |
| Background | `--netlab-learning-surface-bg` (radial wash)                          |
| Radius     | `--netlab-radius-sm/md/lg` (8 / 16 / 24 px) · `--netlab-radius-pill`  |
| Shadow     | `--netlab-learning-shadow` · single value · **does not animate**      |
| Glass      | `--netlab-learning-glass-bg` + `--netlab-learning-glass-blur` · strip |
| Type       | sans-serif body · monospace for tags / metadata                       |
| Transition | 180 ms · 2 axes (border-color + translateY)                           |

Components: `Gallery` (all sections), `PreFlightBrief` (full card view),
`BriefConclusionCard`, `NextScenarioRail`, future sandbox-intro views.

### Why two surfaces?

An earlier draft collapsed everything into terminal-surface. Beginners read the
flat Gallery grid as "documentation" rather than a curated entry point. Adding
learning-surface gave the entry layer the affordance it needed without
compromising the analytical workspace. Going forward: **be conservative — if a
component is unsure which surface to claim, default to terminal.** Do not add a
third surface; propose extending one of the two instead.

The learning-surface washes reference the active accent / background vars via
`color-mix`, so they track the palette, contrast, and color-blind-safe axes
automatically. The `academic` palette additionally desaturates the washes.

---

## Theme Interface

```typescript
import type { NetlabTheme } from '@koseki2580/netlab';

interface NetlabTheme {
  // Backgrounds
  bgPrimary: string; // Main container background
  bgSurface: string; // Toolbar, raised surfaces
  bgElevated: string; // Hover / elevated elements
  bgPanel: string; // Floating overlay panels (supports rgba)

  // Borders
  border: string; // Solid borders
  borderSubtle: string; // Semi-transparent borders (supports rgba)

  // Text
  textPrimary: string; // Main text
  textSecondary: string; // Secondary / label text
  textMuted: string; // Muted / hint text
  textFaint: string; // Very dim text

  // Semantic accents (network-specific)
  accentBlue: string; // Action buttons, primary highlights
  accentGreen: string; // Routers, forward events
  accentRed: string; // Drop / error events
  accentOrange: string; // Warning / advisory validation events
  accentYellow: string; // MAC addresses
  accentCyan: string; // IP addresses, primary text accents

  // Node backgrounds
  nodeRouterBg: string; // Router node container background
  nodeSwitchBg: string; // Switch node container background
  nodeClientBg: string; // Client node container background
  nodeServerBg: string; // Server node container background

  // Learning-surface (second tier — see "Surfaces" above)
  learningSurfaceBg: string; // Page wash (radial gradient)
  learningSurfaceBorder: string; // Card / frame border
  learningSurfaceShadow: string; // The one resting shadow (never animates)
  learningSurfaceHeroBg: string; // Hero card gradient
  learningSurfaceGlassBg: string; // Glass strip background
  learningSurfaceGlassBlur: string; // Glass strip blur amount
}
```

---

## CSS Variable Names

Each `NetlabTheme` field maps to a CSS custom property scoped to the component container:

| Field           | CSS Variable              |
| --------------- | ------------------------- |
| `bgPrimary`     | `--netlab-bg-primary`     |
| `bgSurface`     | `--netlab-bg-surface`     |
| `bgElevated`    | `--netlab-bg-elevated`    |
| `bgPanel`       | `--netlab-bg-panel`       |
| `border`        | `--netlab-border`         |
| `borderSubtle`  | `--netlab-border-subtle`  |
| `borderStrong`  | `--netlab-border-strong`  |
| `textPrimary`   | `--netlab-text-primary`   |
| `textSecondary` | `--netlab-text-secondary` |
| `textMuted`     | `--netlab-text-muted`     |
| `textFaint`     | `--netlab-text-faint`     |
| `accentBlue`    | `--netlab-accent-blue`    |
| `accentGreen`   | `--netlab-accent-green`   |
| `accentRed`     | `--netlab-accent-red`     |
| `accentOrange`  | `--netlab-accent-orange`  |
| `accentYellow`  | `--netlab-accent-yellow`  |
| `accentCyan`    | `--netlab-accent-cyan`    |
| `accentPurple`  | `--netlab-accent-purple`  |
| `nodeRouterBg`  | `--netlab-node-router-bg` |
| `nodeSwitchBg`  | `--netlab-node-switch-bg` |
| `nodeClientBg`  | `--netlab-node-client-bg` |
| `nodeServerBg`  | `--netlab-node-server-bg` |

`borderStrong` is optional (a custom theme without it falls back to `textSecondary`); it is the
border that must stay visible — diagram links and outlined lesson choices — at ≥ 3:1 against every
background (dark `#7c8aa0`, light `#64748b`).

Learning-surface tokens (second tier) and the shared radius scale are emitted
alongside the above. The radius scale is fixed (not a `NetlabTheme` field):

| Field                      | CSS Variable                       |
| -------------------------- | ---------------------------------- |
| `learningSurfaceBg`        | `--netlab-learning-surface-bg`     |
| `learningSurfaceBorder`    | `--netlab-learning-surface-border` |
| `learningSurfaceShadow`    | `--netlab-learning-shadow`         |
| `learningSurfaceHeroBg`    | `--netlab-learning-hero-bg`        |
| `learningSurfaceGlassBg`   | `--netlab-learning-glass-bg`       |
| `learningSurfaceGlassBlur` | `--netlab-learning-glass-blur`     |
| _(fixed)_                  | `--netlab-radius-sm` `8px`         |
| _(fixed)_                  | `--netlab-radius-md` `16px`        |
| _(fixed)_                  | `--netlab-radius-lg` `24px`        |
| _(fixed)_                  | `--netlab-radius-pill` `999px`     |

---

## Repeated Style Primitives

Reusable component-level style primitives live in `src/components/_styles/tokens.ts`.
Use that module for repeated monospace typography, field rows, section headers,
cards, and badge-like status pills. Prefer spreading a token for local
adjustments, for example `style={{ ...CARD, padding: 8 }}`, instead of
copying the whole object into a component.

---

## Built-in Themes

### Dark theme (default)

```typescript
import { NETLAB_DARK_THEME } from '@koseki2580/netlab';

// {
//   bgPrimary:     '#0f172a',
//   bgSurface:     '#1e293b',
//   bgElevated:    '#263144',
//   bgPanel:       'rgba(15, 23, 42, 0.95)',
//   border:        '#334155',
//   borderSubtle:  'rgba(100, 116, 139, 0.4)',
//   textPrimary:   '#e2e8f0',
//   textSecondary: '#94a3b8',
//   textMuted:     '#64748b',
//   textFaint:     '#475569',
//   accentBlue:    '#2563eb',
//   accentGreen:   '#4ade80',
//   accentRed:     '#f87171',
//   accentOrange:  '#f59e0b',
//   accentYellow:  '#fbbf24',
//   accentCyan:    '#7dd3fc',
//   nodeRouterBg:  '#0f2a1a',
//   nodeSwitchBg:  '#0d1f3c',
//   nodeClientBg:  '#0d1a2e',
//   nodeServerBg:  '#0a1f14',
// }
```

### Light theme

```typescript
import { NETLAB_LIGHT_THEME } from '@koseki2580/netlab';

// {
//   bgPrimary:     '#f8fafc',
//   bgSurface:     '#f1f5f9',
//   bgElevated:    '#e2e8f0',
//   bgPanel:       'rgba(248, 250, 252, 0.95)',
//   border:        '#cbd5e1',
//   borderSubtle:  'rgba(148, 163, 184, 0.4)',
//   textPrimary:   '#0f172a',
//   textSecondary: '#475569',
//   textMuted:     '#94a3b8',
//   textFaint:     '#cbd5e1',
//   accentBlue:    '#2563eb',
//   accentGreen:   '#16a34a',
//   accentRed:     '#dc2626',
//   accentOrange:  '#f59e0b',
//   accentYellow:  '#d97706',
//   accentCyan:    '#0284c7',
//   nodeRouterBg:  '#f0fdf4',
//   nodeSwitchBg:  '#eff6ff',
//   nodeClientBg:  '#f0f9ff',
//   nodeServerBg:  '#f0fdf4',
// }
```

---

## Usage

### Via `theme` prop (React)

Pass a full or partial `NetlabTheme` object to `NetlabApp`. Unspecified fields fall back to `NETLAB_DARK_THEME`.

```tsx
import { NetlabApp, NETLAB_LIGHT_THEME } from '@koseki2580/netlab';

// Use the built-in light theme
<NetlabApp
  topology={topology}
  theme={NETLAB_LIGHT_THEME}
/>

// Override only specific tokens
<NetlabApp
  topology={topology}
  theme={{ bgPrimary: '#ffffff', bgSurface: '#f0f0f0' }}
/>
```

### Via CSS (no JavaScript)

Because the variables are set on the container element, a host page can override them with a CSS rule that targets any ancestor of the container, or directly on the container via `className`:

```css
/* In your host page stylesheet */
.my-netlab-wrapper {
  --netlab-bg-primary: #ffffff;
  --netlab-bg-surface: #f1f5f9;
  --netlab-text-primary: #0f172a;
  --netlab-border: #cbd5e1;
}
```

```tsx
<div className="my-netlab-wrapper">
  <NetlabApp topology={topology} />
</div>
```

> CSS overrides take precedence over variables injected by the `theme` prop because inline styles are overridden by external stylesheets that set variables on an ancestor. If you mix both, prefer one approach per use case.

---

## `themeToVars` utility

The helper used internally is also exported, in case you want to apply theme variables to a custom wrapper element:

```typescript
import { themeToVars, NETLAB_LIGHT_THEME } from '@koseki2580/netlab';

const vars = themeToVars(NETLAB_LIGHT_THEME);
// → { '--netlab-bg-primary': '#f8fafc', '--netlab-bg-surface': '#f1f5f9', ... }

<div style={vars}>...</div>
```

An optional second argument layers theme **axes** on top of the base theme:

```typescript
themeToVars(NETLAB_LIGHT_THEME, { palette: 'academic', density: 'relaxed' });
```

Omitting the argument (or omitting a particular axis) preserves the pre-axis behavior, so existing callers are unaffected.

## Theme axes (palette · density · audience)

Three orthogonal axes are available on top of the dark/light **mode** axis:

| Axis       | Values                                       | Effect                                                                     |
| ---------- | -------------------------------------------- | -------------------------------------------------------------------------- |
| `palette`  | `studio` (default) · `academic`              | Overrides the accent channel (`accent-green/-cyan/-blue/...`).             |
| `density`  | `compact` · `standard` (default) · `relaxed` | Emits `--netlab-pad / -gap / -font / -title / -eyebrow` for layout sizing. |
| `audience` | `learner` · `pro` (default)                  | Surfaced via context; components opt in to show or hide explanatory copy.  |

The `studio` palette keeps the saturated accent colors used by the existing built-in themes; `academic` desaturates them toward primary-color territory for projector and print-friendly readability.

`NetlabThemeScope` accepts the axes as props and emits matching data-attributes on the wrapper:

```tsx
<NetlabThemeScope palette="academic" density="relaxed" audience="learner">
  <NetlabApp topology={topology} />
</NetlabThemeScope>
```

The wrapper element gets `data-netlab-palette="academic" data-netlab-density="relaxed" data-netlab-audience="learner"`. Host CSS can target descendants by those attributes when needed.

### Reading axes from descendants

Use `useNetlabTheme()` to read the resolved axes (plus `theme` and `colorMode`) from any descendant of `NetlabThemeScope`:

```tsx
import { useNetlabTheme } from '@koseki2580/netlab';

function HintBlock() {
  const { audience } = useNetlabTheme();
  if (audience !== 'learner') return null;
  return <aside>…explainer copy…</aside>;
}
```

### URL persistence

The demo app uses `useUrlParamSync(key, value, { defaultValue })` to two-way bind axis state to URL search params without firing a navigation event. Defaults are omitted so shareable URLs stay clean. Example URLs that pre-configure a session:

```text
/?palette=academic&density=relaxed
/?audience=learner&theme=dark
```

## Primitive Composition

`NetlabApp` is the batteries-included entry point: it injects `--netlab-*` variables and keeps `ReactFlow`'s `colorMode` aligned automatically.

If you compose the lower-level primitives yourself, you must provide that theme scope explicitly. The supported wrapper is `NetlabThemeScope`:

```tsx
import {
  NetlabThemeScope,
  NetlabProvider,
  SimulationProvider,
  NetlabCanvas,
  SimulationControls,
  RouteTable,
  NETLAB_LIGHT_THEME,
} from '@koseki2580/netlab';

<NetlabThemeScope theme={NETLAB_LIGHT_THEME}>
  <NetlabProvider topology={topology}>
    <SimulationProvider>
      <SimulationControls />
      <NetlabCanvas />
      <RouteTable />
    </SimulationProvider>
  </NetlabProvider>
</NetlabThemeScope>;
```

`NetlabThemeScope`:

- merges partial overrides on top of `NETLAB_DARK_THEME`
- injects the `--netlab-*` CSS variables for all descendants
- provides the resolved `colorMode` to `NetlabCanvas` when the prop is omitted

If you skip both `NetlabApp` and `NetlabThemeScope`, components that use `var(--netlab-*)` fall back to browser defaults. In practice this makes panel text render black-on-dark, node labels lose their intended colors, and simulation overlays become visually inconsistent.

---

## Scope

The theming system covers UI chrome and node rendering. Container backgrounds, overlay panels, toolbars, text, borders, node backgrounds, node icons, node handles, and edge state colors all consume `--netlab-*` variables. See [Node Theming](./node-theming.md) for the node-specific token and styling rules.

## React Flow Color Mode Alignment

Netlab uses React Flow as its canvas engine. React Flow maintains its own internal CSS variable layer (`--xy-*`) for pane backgrounds, background dots, handle colors, minimap surfaces, and controls. Those variables are independent of the `--netlab-*` theme tokens injected by `NetlabApp`.

`ReactFlow`'s `colorMode` prop must stay aligned with the resolved Netlab theme:

- `colorMode="dark"` keeps React Flow's dark pane and control palette
- `colorMode="light"` switches React Flow to its light/transparent pane and light-mode control palette

`NetlabApp` derives the correct `colorMode` from the resolved theme's `bgPrimary` value using perceived luminance (ITU-R BT.601):

```ts
luminance = 0.299 * R + 0.587 * G + 0.114 * B;
colorMode = luminance > 128 ? 'light' : 'dark';
```

`NetlabCanvas` accepts an optional `colorMode` prop and forwards it to `ReactFlow`. Inside `NetlabThemeScope`, `NetlabCanvas` inherits the resolved mode automatically. Consumers who bypass both `NetlabApp` and `NetlabThemeScope` must pass the correct `colorMode` explicitly when using a light background.

This derivation only applies to colors supplied through the `theme` prop. If a host page overrides `--netlab-*` variables purely through external CSS, `NetlabApp` cannot infer React Flow's mode from those runtime CSS values, so direct `NetlabCanvas` embeddings should set `colorMode` explicitly for light-mode canvases.

If `colorMode` and the active theme do not match, React Flow renders its pane with the wrong `--xy-*` palette. In practice, a light Netlab theme paired with `colorMode="dark"` produces a dark canvas overlay that hides pane details, makes node/default-handle styling illegible, and blocks expected pointer interaction on the canvas.
