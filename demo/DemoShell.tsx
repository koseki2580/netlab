import type React from 'react';
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { CommandPalette, type CommandPaletteItem } from '../src/components/CommandPalette';
import { KeyboardHelpOverlay } from '../src/components/KeyboardHelpOverlay';
import { NavRail, type NavRailItem, type NavRailView } from '../src/components/NavRail';
import { NetlabThemeScope } from '../src/components/NetlabThemeScope';
import {
  themeToVars,
  NETLAB_DARK_THEME,
  NETLAB_LIGHT_THEME,
  type NetlabAudience,
  type NetlabCbSafe,
  type NetlabContrast,
  type NetlabDensity,
  type NetlabPalette,
  type NetlabTheme,
} from '../src/theme';
import { scenarioRegistry, scenariosInGroup } from '../src/scenarios';
import { installKeymap, type KeymapActions } from '../src/utils/keymap';
import { useViewport } from '../src/utils/useViewport';
import { E2eTraceHook } from './__e2e_hook';
import { ShellChromeProvider } from './ShellChromeContext';
import { TouchHelpOverlay } from './components/TouchHelpOverlay';
import { I18nProvider } from '../src/i18n/I18nProvider';
import { readLearningLocale } from './learning/learningLocale';
import { systemThemeMode } from './sitePreferences';
import { DEMO_COPY_JA } from './galleryJa';
import { LESSONS, SCENARIO_ROUTES, type Lesson } from './lessonManifest';
import { GalleryLocaleProvider } from './localeContext';
import { examLevelFromSearch, examRoute } from './course/examAttempt';

const GITHUB_ICON = (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
  </svg>
);

const isE2e =
  (import.meta as ImportMeta & { readonly env?: { readonly VITE_E2E?: string } }).env?.VITE_E2E ===
  'true';

/**
 * Read the persisted settings so a lesson honours the gallery's Settings panel.
 *
 * The panel offers five axes and writes all five to storage; a lesson used to
 * honour two of them, so a learner who chose Light got a dark lesson with no
 * way to tell whether the setting had been ignored or forgotten.
 *
 * Only what is actually stored is applied, except the theme: with none stored
 * it follows the browser's colour scheme, the gallery's default too (REQ-557).
 */
function readPersistedAxes(): {
  colorBlindSafe: NetlabCbSafe;
  contrast: NetlabContrast;
  theme?: Partial<NetlabTheme>;
  palette?: NetlabPalette;
  density?: NetlabDensity;
  audience?: NetlabAudience;
} {
  let colorBlindSafe: NetlabCbSafe = 'off';
  let contrast: NetlabContrast = 'normal';
  let theme: Partial<NetlabTheme> | undefined;
  let palette: NetlabPalette | undefined;
  let density: NetlabDensity | undefined;
  let audience: NetlabAudience | undefined;
  try {
    const storage = window.localStorage;
    if (storage.getItem('nl_a11y_cbsafe') === 'on') colorBlindSafe = 'on';
    if (storage.getItem('nl_a11y_contrast') === 'more') contrast = 'more';

    // A stored choice wins; with none, the browser's colour scheme decides, as
    // it does in the gallery, so the two never disagree (REQ-557).
    const storedTheme = storage.getItem('netlab-theme-mode');
    const themeMode =
      storedTheme === 'light' || storedTheme === 'dark' ? storedTheme : systemThemeMode();
    theme = themeMode === 'light' ? NETLAB_LIGHT_THEME : NETLAB_DARK_THEME;

    const storedPalette = storage.getItem('netlab-palette');
    if (storedPalette === 'studio' || storedPalette === 'academic') palette = storedPalette;

    const storedDensity = storage.getItem('netlab-density');
    if (storedDensity === 'standard' || storedDensity === 'compact') density = storedDensity;

    const storedAudience = storage.getItem('netlab-audience');
    if (storedAudience === 'learner' || storedAudience === 'pro') audience = storedAudience;
  } catch {
    /* localStorage unavailable — fall back to defaults */
  }
  return {
    colorBlindSafe,
    contrast,
    ...(theme ? { theme } : {}),
    ...(palette ? { palette } : {}),
    ...(density ? { density } : {}),
    ...(audience ? { audience } : {}),
  };
}

/**
 * A thumb's worth of target (44 by 44 CSS px) for the small controls every
 * lesson shares: the canvas's zoom buttons were 28 by 24, the way back 22 high,
 * a lesson's text fields 26. Applied where the pointer is coarse and on the
 * narrow layout, so the mouse layout keeps its compact controls.
 */
const TOUCH_TARGETS: readonly (readonly [selectors: readonly string[], css: string])[] = [
  [['[data-testid="maxgraph-controls"] button'], 'min-width:44px !important;min-height:44px'],
  [
    [
      '[data-testid="demo-shell-back"]',
      '[data-testid="course-send"]',
      '[data-testid="course-next"]',
    ],
    'min-width:44px;min-height:44px',
  ],
  // Taller without making its line taller: the extra height lies in the
  // panel's padding above and the gap below, so "send" stays on the first screen.
  [['[data-testid="course-back"]'], 'min-height:44px;margin-block:-13px'],
  [
    ['main input:not([type="checkbox"]):not([type="radio"]):not([type="range"])', 'main select'],
    'min-height:44px;min-width:44px',
  ],
  // Everything else a finger presses: the bottom bar's icons (32px), a
  // lesson's small toggles, close and clear marks (15px), its step and play
  // buttons, tabs and "more detail" lines. The devices drawn on the diagram
  // are sized by its zoom, so they are left to it.
  [
    [
      'button:not([data-testid="topology-node"] *)',
      '[role="tab"]',
      'header a[href]',
      '[data-testid="demo-shell-bottom-bar"] a[href]',
    ],
    // Important: the rail and command-bar buttons reset every property inline
    // (`all: unset`) and drew 32 and 10–28px boxes, with only an invisible
    // overlay that overlapped the next button.
    'min-width:44px !important;min-height:44px !important',
  ],
  [['summary'], 'min-height:44px;display:flex;align-items:center;gap:6px'],
];
const TOUCH_RULES = TOUCH_TARGETS.map(
  ([selectors, css]) =>
    `${selectors.map((selector) => `[data-netlab-sim-shell] ${selector}`).join(',')}{${css}}`,
).join('');
/**
 * The lessons laid out as a canvas beside a 360px column (`data-lesson-grid`)
 * stack on a phone: beside the column the canvas was 14px wide. The canvas
 * takes a phone's height of its own instead of the 560px it has beside it.
 */
const NARROW_RULES =
  '[data-lesson-grid]{grid-template-columns:minmax(0,1fr) !important;min-height:0 !important;' +
  'height:100% !important;overflow-y:auto;align-content:start}' +
  '[data-lesson-grid]>section{min-height:0 !important}' +
  '[data-lesson-grid] [data-testid="netlab-canvas"]{height:300px !important}';

/**
 * A toast's close mark (11×14) is drawn outside the shell, over the page, and
 * sets its own size with `all: unset`.
 */
const TOAST_RULES =
  '[data-testid="toast-card"] button{min-width:44px !important;min-height:44px !important;' +
  'display:inline-flex !important;align-items:center;justify-content:center}';

/** Always on the narrow layout; on the wide one only where the pointer is coarse. */
const touchCss = (narrow: boolean) =>
  narrow
    ? TOUCH_RULES + NARROW_RULES + TOAST_RULES
    : `@media (pointer:coarse){${TOUCH_RULES}${TOAST_RULES}}`;

/**
 * The concept check is loaded only when a learner opens it: the panel and its
 * strings stay out of every lesson's first download.
 */
const LazyConceptCheckPanel = lazy(() =>
  import('../src/components/learning/ConceptCheckPanel').then((module) => ({
    default: module.ConceptCheckPanel,
  })),
);

/**
 * Opened from the end of a lesson, the check unfolds below the fold, and its
 * panel and words load in stages: while it settles, keep it on screen (REQ-425).
 */
function BringIntoView({ target }: { target: React.RefObject<HTMLElement | null> }) {
  useEffect(() => {
    const element = target.current;
    if (!element) return undefined;
    const bring = () => element.scrollIntoView?.({ block: 'start' });
    bring();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(bring);
    observer.observe(element);
    const stop = window.setTimeout(() => observer.disconnect(), 1500);
    return () => {
      window.clearTimeout(stop);
      observer.disconnect();
    };
  }, [target]);
  return null;
}

/**
 * After the lesson, a collapsed check in the lesson's own deck. Its summary
 * schedules the answers for review like any other concept check.
 */
function LessonConceptCheck({
  deckId,
  locale,
  isNarrow,
}: {
  deckId: string;
  locale: 'en' | 'ja';
  isNarrow: boolean;
}) {
  const [open, setOpen] = useState(false);
  const section = useRef<HTMLElement>(null);
  return (
    <section
      ref={section}
      aria-label={locale === 'ja' ? '理解度チェック' : 'Check yourself'}
      style={{
        borderTop: '1px solid var(--netlab-border)',
        background: 'var(--netlab-bg-surface)',
        // On a phone the check's own frame keeps the inset: padding here too nested its
        // card in a padded card and lost the width the options need (REQ-428).
        padding: isNarrow ? '8px 0' : '8px 16px',
      }}
    >
      <button
        type="button"
        data-testid="lesson-concept-open"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="netlab-focus-ring"
        style={{
          background: 'none',
          border: '1px solid var(--netlab-accent-cyan)',
          borderRadius: 6,
          padding: '6px 10px',
          minHeight: 44,
          marginInline: isNarrow ? 16 : 0,
          color: 'var(--netlab-text-primary)',
          fontFamily: 'monospace',
          fontSize: 13,
          fontWeight: 700,
          cursor: 'pointer',
        }}
      >
        {open ? '▾ ' : '▸ '}
        {locale === 'ja'
          ? '理解度チェック（このレッスンの問題）'
          : 'Check yourself — questions on this lesson'}
      </button>
      {open && (
        <div style={{ marginTop: 8 }}>
          <Suspense fallback={null}>
            <LazyConceptCheckPanel deckId={deckId} />
          </Suspense>
        </div>
      )}
      {open && <BringIntoView target={section} />}
    </section>
  );
}

interface DemoShellProps {
  title: string;
  desc: string;
  children: React.ReactNode;
  embedded?: boolean;
}

export default function DemoShell({ title, desc, children, embedded = false }: DemoShellProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [registeredActions, setRegisteredActions] = useState<KeymapActions>({});
  const [registeredPaletteItems, setRegisteredPaletteItems] = useState<CommandPaletteItem[]>([]);
  const view: NavRailView = location.pathname === '/' ? 'gallery' : 'simulator';
  const settings = useMemo(() => readPersistedAxes(), []);
  // The shell chrome needs the resolved theme too; the scope below resolves the
  // same way for the lesson itself.
  const shellTheme = useMemo<NetlabTheme>(
    () => ({ ...NETLAB_DARK_THEME, ...settings.theme }),
    [settings.theme],
  );
  // Keyboard users would otherwise tab through the whole nav rail + chrome before
  // reaching the demo. A skip link (hidden until focused) jumps straight there.
  const [skipFocused, setSkipFocused] = useState(false);

  // The language chosen in the gallery. Read once: choosing another happens on
  // the gallery page, and arriving back here mounts the shell afresh.
  const [locale] = useState(readLearningLocale);
  // The lesson's name and summary in that language, from the translations the
  // gallery card shows, so the card and the page it opens cannot disagree. A
  // page with no entry keeps what it was given.
  const translatedCopy = locale === 'ja' ? DEMO_COPY_JA[location.pathname] : undefined;
  const shownTitle = translatedCopy?.title ?? title;
  const shownDesc = translatedCopy?.desc ?? desc;
  const conceptDeck = embedded
    ? undefined
    : (LESSONS as readonly Lesson[]).find((lesson) => lesson.path === location.pathname)
        ?.conceptDeck;
  // A lesson opened from the final test names that test's level in its address,
  // so the learner has a way back to their answers and not only to the gallery.
  const examToReturnTo = examLevelFromSearch(location.search);

  // Keep <html lang> in step with the chosen locale so screen readers use the
  // right pronunciation for Japanese content.
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  // Descriptive per-demo <title> (WCAG 2.4.2): a single generic title leaves
  // screen-reader, tab and history users unable to tell the demos apart.
  useEffect(() => {
    document.title = `${shownTitle} – netlab`;
  }, [shownTitle]);
  // S1 — below 900px the rail becomes a bottom bar and the shell switches to a
  // single vertical column so iframe/phone embeds don't horizontally scroll.
  const { isNarrow } = useViewport();
  const touchHelp =
    isNarrow ||
    (typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches === true);

  const openPalette = useCallback(() => {
    setHelpOpen(false);
    setPaletteOpen(true);
  }, []);

  const togglePalette = useCallback(() => {
    setHelpOpen(false);
    setPaletteOpen((value) => !value);
  }, []);

  const openHelp = useCallback(() => {
    setPaletteOpen(false);
    setHelpOpen(true);
  }, []);

  // R1 — the global `?` key is inert while the pre-flight brief full card owns
  // the screen (it has its own affordances; `B` reopens it per 07 P11). The
  // explicit entry points (StatusLine `? help`, rail Help, palette command)
  // still open the cheat sheet unconditionally.
  const openHelpFromKey = useCallback(() => {
    if (
      typeof document !== 'undefined' &&
      document.querySelector('[data-testid="preflight-fullcard"]')
    ) {
      return;
    }
    openHelp();
  }, [openHelp]);

  const closeShellOverlays = useCallback(() => {
    setPaletteOpen(false);
    setHelpOpen(false);
  }, []);

  const registerKeymapActions = useCallback((actions: KeymapActions) => {
    setRegisteredActions(actions);
    return () => setRegisteredActions({});
  }, []);

  const registerPaletteItems = useCallback((items: CommandPaletteItem[]) => {
    setRegisteredPaletteItems(items);
    return () => setRegisteredPaletteItems([]);
  }, []);

  const selectView = (nextView: NavRailView) => {
    if (nextView === 'gallery') {
      navigate('/');
    }
  };

  // P4 — caller-controlled nav items. Only views that are actually wired ship
  // here; the rail no longer hardcodes disabled "not wired yet" placeholders.
  // A "Run" item that marked the current page did nothing when tapped (REQ-425).
  const navItems: NavRailItem[] = [
    {
      id: 'gallery',
      label: locale === 'ja' ? 'レッスン一覧' : 'Browse',
      icon: '⊞',
      active: view === 'gallery',
      onClick: () => selectView('gallery'),
    },
  ];

  const commandItems = useMemo<CommandPaletteItem[]>(() => {
    const scenarioItems = scenarioRegistry
      .list()
      .map((scenario): CommandPaletteItem | null => {
        const path = SCENARIO_ROUTES[scenario.metadata.id];
        if (!path) return null;
        return {
          id: `scenario:${scenario.metadata.id}`,
          label: scenario.metadata.title,
          subtitle: scenario.metadata.summary,
          group: 'Scenarios',
          keywords: [
            scenario.metadata.id,
            ...scenario.metadata.protocols,
            scenario.metadata.difficulty,
          ],
          onSelect: () => {
            void navigate(path);
          },
        };
      })
      .filter((item): item is CommandPaletteItem => item !== null);

    // M4 — "compare with <sibling>" for the scenario on the current route.
    const currentScenarioId = Object.keys(SCENARIO_ROUTES).find(
      (id) => SCENARIO_ROUTES[id] === location.pathname,
    );
    const currentGroup = currentScenarioId
      ? scenarioRegistry.get(currentScenarioId)?.topologyGroup
      : undefined;
    const compareItems: CommandPaletteItem[] = currentGroup
      ? scenariosInGroup(currentGroup)
          .filter((sibling) => sibling.metadata.id !== currentScenarioId)
          .map((sibling) => ({
            id: `compare:${currentScenarioId}:${sibling.metadata.id}`,
            label: `Compare with ${sibling.metadata.title}`,
            subtitle: 'Open both scenarios side by side',
            group: 'Commands',
            keywords: ['compare', sibling.metadata.id, ...sibling.metadata.protocols],
            onSelect: () => {
              void navigate(`/compare/${currentScenarioId}/${sibling.metadata.id}`);
            },
          }))
      : [];

    return [
      ...scenarioItems,
      ...compareItems,
      ...registeredPaletteItems,
      {
        id: 'command:gallery',
        label: 'Open Gallery',
        subtitle: 'Return to the demo gallery',
        group: 'Commands',
        keywords: ['browse', 'home'],
        onSelect: () => {
          void navigate('/');
        },
      },
      {
        id: 'command:help',
        label: 'Show keyboard shortcuts',
        subtitle: 'Open the shell help popover',
        group: 'Commands',
        keywords: ['help', 'shortcuts', '?'],
        onSelect: openHelp,
      },
    ];
  }, [navigate, openHelp, registeredPaletteItems, location.pathname]);

  useEffect(() => {
    if (embedded) return undefined;
    return installKeymap({
      togglePalette,
      openHelp: openHelpFromKey,
      closeOverlays: closeShellOverlays,
      ...registeredActions,
    });
  }, [closeShellOverlays, embedded, openHelpFromKey, registeredActions, togglePalette]);

  const shellChrome = useMemo(
    () => ({
      openPalette,
      togglePalette,
      openHelp,
      closeShellOverlays,
      registerKeymapActions,
      registerPaletteItems,
    }),
    [
      closeShellOverlays,
      openHelp,
      openPalette,
      registerKeymapActions,
      registerPaletteItems,
      togglePalette,
    ],
  );

  return (
    // The whole shell follows the learner's language, not only the lesson:
    // the navigation rail sat outside the provider and stayed English.
    <I18nProvider locale={locale}>
      <div
        data-testid="netlab-root"
        data-netlab-sim-shell
        data-narrow={isNarrow ? '' : undefined}
        className="netlab-sim-shell"
        style={{
          // The theme's variables reach the shell chrome, not just the lesson
          // inside it: this element sits outside NetlabThemeScope, and while its
          // background was a fixed slate a learner who chose Light got a light
          // lesson framed in a dark shell.
          ...themeToVars(shellTheme),
          display: 'flex',
          // `100dvh` tracks the visible viewport on iOS Safari where the toolbar
          // shrinks the usable area — `100vh` would overflow under the chrome.
          flexDirection: isNarrow ? 'column' : 'row',
          height: '100dvh',
          overflow: 'hidden',
          background: 'var(--netlab-bg-primary)',
        }}
      >
        <style>{touchCss(isNarrow)}</style>
        <button
          type="button"
          data-testid="skip-to-content"
          onFocus={() => setSkipFocused(true)}
          onBlur={() => setSkipFocused(false)}
          onClick={() => document.getElementById('netlab-demo-content')?.focus()}
          style={{
            position: 'absolute',
            left: 8,
            top: skipFocused ? 8 : -48,
            zIndex: 1000,
            padding: '8px 14px',
            background: 'var(--netlab-accent-blue)',
            color: '#ffffff',
            border: 'none',
            borderRadius: 6,
            fontFamily: 'monospace',
            fontSize: 13,
            cursor: 'pointer',
            transition: 'top 120ms ease',
          }}
        >
          {locale === 'ja' ? 'コンテンツへ移動' : 'Skip to content'}
        </button>
        {!embedded && !isNarrow && (
          <NavRail
            items={navItems}
            onOpenBrand={() => selectView('gallery')}
            onOpenHelp={openHelp}
          />
        )}
        <div
          style={{ display: 'flex', flexDirection: 'column', flex: 1, minWidth: 0, minHeight: 0 }}
        >
          {!embedded && (
            <header
              style={{
                // Less air on a narrow screen: the way back is a full 44px
                // target there, and the lesson needs the height more.
                padding: isNarrow ? '4px 12px' : '10px 16px',
                background: 'var(--netlab-bg-surface)',
                borderBottom: '1px solid var(--netlab-border)',
                display: 'flex',
                alignItems: 'center',
                gap: isNarrow ? 8 : 16,
                flexWrap: isNarrow ? 'wrap' : 'nowrap',
                flexShrink: 0,
              }}
            >
              {examToReturnTo !== undefined && (
                <button
                  type="button"
                  data-testid="demo-shell-back-to-exam"
                  onClick={() => void navigate(examRoute(examToReturnTo))}
                  className="netlab-focus-ring"
                  style={{
                    background: 'none',
                    border: '1px solid var(--netlab-accent-cyan)',
                    borderRadius: 6,
                    padding: '4px 8px',
                    minHeight: isNarrow ? 44 : undefined,
                    color: 'var(--netlab-text-primary)',
                    fontFamily: 'monospace',
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {locale === 'ja' ? '← テストに戻る' : '← Back to the test'}
                </button>
              )}
              {/* The way back, in words. The only exits used to be two icons in
                the rail whose names were English tooltips. */}
              <button
                type="button"
                data-testid="demo-shell-back"
                onClick={() => void navigate('/')}
                className="netlab-focus-ring"
                style={{
                  background: 'none',
                  border: '1px solid var(--netlab-border)',
                  borderRadius: 6,
                  padding: '4px 8px',
                  color: 'var(--netlab-text-secondary)',
                  fontFamily: 'monospace',
                  fontSize: 12,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                }}
              >
                {locale === 'ja' ? '← レッスン一覧へ' : '← All lessons'}
              </button>
              <span
                data-testid="demo-shell-brand"
                style={{
                  color: 'var(--netlab-text-primary)',
                  fontWeight: 'bold',
                  fontFamily: 'monospace',
                  fontSize: 15,
                  // On a wide screen the description gives way, not the name or the title (REQ-424g).
                  ...(isNarrow ? {} : { whiteSpace: 'nowrap' as const, flexShrink: 0 }),
                }}
              >
                📡 netlab
              </span>
              <h1
                data-testid="demo-shell-title"
                style={{
                  margin: 0,
                  color: 'var(--netlab-text-secondary)',
                  fontFamily: 'monospace',
                  fontSize: 14,
                  fontWeight: 600,
                  ...(isNarrow ? {} : { whiteSpace: 'nowrap' as const, flexShrink: 0 }),
                }}
              >
                {shownTitle}
              </h1>
              <span
                data-testid="demo-shell-desc"
                style={{
                  color: 'var(--netlab-text-secondary)',
                  fontSize: 12,
                  fontFamily: 'monospace',
                  ...(isNarrow ? {} : { flex: '1 1 auto', minWidth: 0 }),
                }}
              >
                {shownDesc}
              </span>
              {/* Not on a phone: there it took a 44px row of its own above a
                  diagram that needs the height, and the gallery links to it. */}
              {!isNarrow && (
                <a
                  href="https://github.com/koseki2580/netlab"
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    marginLeft: 'auto',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    color: 'var(--netlab-text-secondary)',
                    textDecoration: 'none',
                    fontFamily: 'monospace',
                    fontSize: 12,
                  }}
                  onMouseEnter={(event) => {
                    (event.currentTarget as HTMLAnchorElement).style.color =
                      'var(--netlab-text-secondary)';
                  }}
                  onMouseLeave={(event) => {
                    (event.currentTarget as HTMLAnchorElement).style.color =
                      'var(--netlab-text-secondary)';
                  }}
                >
                  {GITHUB_ICON}
                  GitHub
                </a>
              )}
            </header>
          )}
          <NetlabThemeScope {...settings} style={{ flex: 1, overflow: 'hidden' }}>
            {isE2e && <E2eTraceHook />}
            <ShellChromeProvider value={shellChrome}>
              {/* Skip-link target + main landmark. height:100% keeps the drill
                frames' own scroll working (they constrain to this slot and
                scroll internally). */}
              <main
                id="netlab-demo-content"
                tabIndex={-1}
                style={{
                  height: '100%',
                  outline: 'none',
                  // With a check below it, the lesson keeps the full height and the page scrolls
                  // to the check, so a canvas is never shrunk below a readable size (TC-721, TC-842).
                  ...(conceptDeck ? { overflowY: 'auto' as const } : {}),
                }}
              >
                {/* Every lesson inside follows the same choice: NetlabProvider
                  inherits it when a lesson does not name a language itself. */}
                <I18nProvider locale={locale}>
                  {conceptDeck ? (
                    <>
                      <div style={{ height: '100%', overflow: 'auto' }}>
                        <GalleryLocaleProvider locale={locale}>{children}</GalleryLocaleProvider>
                      </div>
                      <LessonConceptCheck
                        deckId={conceptDeck}
                        locale={locale}
                        isNarrow={isNarrow}
                      />
                    </>
                  ) : (
                    <GalleryLocaleProvider locale={locale}>{children}</GalleryLocaleProvider>
                  )}
                </I18nProvider>
              </main>
            </ShellChromeProvider>
            {!embedded && (
              <>
                <CommandPalette
                  open={paletteOpen}
                  items={commandItems}
                  onClose={() => setPaletteOpen(false)}
                />
                {/* On a touch screen help says what to tap; the keyboard list is
                    for a page used with keys. */}
                {touchHelp ? (
                  <TouchHelpOverlay
                    open={helpOpen}
                    onClose={() => setHelpOpen(false)}
                    locale={locale === 'ja' ? 'ja' : 'en'}
                  />
                ) : (
                  <KeyboardHelpOverlay open={helpOpen} onClose={() => setHelpOpen(false)} />
                )}
              </>
            )}
          </NetlabThemeScope>
        </div>
        {!embedded && isNarrow && (
          // In the column, not over it: the lesson above ends where this bar
          // begins, so nothing of a lesson can lie under it.
          <div data-testid="demo-shell-bottom-bar" style={{ flexShrink: 0 }}>
            <NavRail
              variant="bottom"
              items={navItems}
              onOpenBrand={() => selectView('gallery')}
              onOpenHelp={openHelp}
            />
          </div>
        )}
      </div>
    </I18nProvider>
  );
}
