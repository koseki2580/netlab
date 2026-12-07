import type React from 'react';
import { createContext, useMemo, type ReactNode } from 'react';
import {
  NETLAB_DARK_THEME,
  themeToVars,
  type NetlabAudience,
  type NetlabCbSafe,
  type NetlabContrast,
  type NetlabDensity,
  type NetlabPalette,
  type NetlabTheme,
} from '../theme';
import { resolveColorMode, type NetlabColorMode } from '../utils/themeUtils';

export interface NetlabThemeScopeValue {
  theme: NetlabTheme;
  colorMode: NetlabColorMode;
  /** Resolved palette axis. Defaults to `studio`. */
  palette: NetlabPalette;
  /** Resolved density axis. Defaults to `standard`. */
  density: NetlabDensity;
  /** Resolved audience axis. Defaults to `learner`. */
  audience: NetlabAudience;
  /** Resolved color-blind-safe axis. Defaults to `off`. */
  colorBlindSafe: NetlabCbSafe;
  /** Resolved contrast axis. Defaults to `normal`. */
  contrast: NetlabContrast;
}

export const NetlabThemeScopeContext = createContext<NetlabThemeScopeValue | null>(null);

/** Props of {@link NetlabThemeScope}. */
export interface NetlabThemeScopeProps {
  /** Theme tokens; missing fields fall back to `NETLAB_DARK_THEME`. Applied as `--netlab-*` CSS custom properties. */
  theme?: Partial<NetlabTheme>;
  /** Accent flavor — `studio` (default) keeps current accents; `academic` mutes them. */
  palette?: NetlabPalette;
  /** Layout density — drives `--netlab-pad / -gap / -font / -title / -eyebrow`. Default `standard`. */
  density?: NetlabDensity;
  /** Audience flag — `learner` (default) shows scaffolding copy, `pro` hides it. */
  audience?: NetlabAudience;
  /** Color-blind-safe accent remap — `off` (default) or `on`. */
  colorBlindSafe?: NetlabCbSafe;
  /** Contrast level — `normal` (default) or `more`. */
  contrast?: NetlabContrast;
  /** Styles merged into the scope's wrapper div, which defaults to a full-size flex column. */
  style?: React.CSSProperties;
  /** CSS class for the scope's wrapper div. */
  className?: string;
  /** Content that receives the theme. */
  children: ReactNode;
}

/**
 * Applies a netlab theme to its children as `--netlab-*` CSS custom properties
 * on a wrapper div, and provides the resolved theme to netlab components inside it.
 */
export function NetlabThemeScope({
  theme,
  palette = 'studio',
  density = 'standard',
  audience = 'learner',
  colorBlindSafe = 'off',
  contrast = 'normal',
  style,
  className,
  children,
}: NetlabThemeScopeProps) {
  const resolvedTheme = useMemo<NetlabTheme>(() => ({ ...NETLAB_DARK_THEME, ...theme }), [theme]);

  const colorMode = useMemo(
    () => resolveColorMode(resolvedTheme.bgPrimary),
    [resolvedTheme.bgPrimary],
  );

  const value = useMemo<NetlabThemeScopeValue>(
    () => ({
      theme: resolvedTheme,
      colorMode,
      palette,
      density,
      audience,
      colorBlindSafe,
      contrast,
    }),
    [resolvedTheme, colorMode, palette, density, audience, colorBlindSafe, contrast],
  );

  return (
    <NetlabThemeScopeContext.Provider value={value}>
      {/* Focus ring CSS injected here so it scopes to netlab subtrees */}
      <style>{`
        .netlab-focus-ring:focus-visible {
          outline: 2px solid var(--netlab-focus-ring, var(--netlab-accent-blue));
          outline-offset: 2px;
        }
      `}</style>
      <div
        data-netlab-palette={palette}
        data-netlab-density={density}
        data-netlab-audience={audience}
        data-cbsafe={colorBlindSafe}
        data-contrast={contrast}
        style={{
          ...themeToVars(resolvedTheme, { palette, density, colorBlindSafe, contrast }),
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          minHeight: 0,
          minWidth: 0,
          background: 'var(--netlab-bg-primary)',
          color: 'var(--netlab-text-primary)',
          ...style,
        }}
        className={className}
      >
        {children}
      </div>
    </NetlabThemeScopeContext.Provider>
  );
}
