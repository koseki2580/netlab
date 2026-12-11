import { createContext } from 'react';

/**
 * Whether an ancestor that is not a `NetlabThemeScope` (the `NetlabApp`
 * container) already sets the `--netlab-*` variables, so `NetlabCanvas` must
 * not set its fallback theme over them (REQ-577).
 */
export const ThemeVarsSetContext = createContext(false);
