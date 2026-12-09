// Register layer plugins before any component renders (side-effect imports)
import '../src/layers/l1-physical/index';
import '../src/layers/l2-datalink/index';
import '../src/layers/l3-network/index';
import '../src/layers/l4-transport/index';
import '../src/layers/l7-application/index';

// Flow-v1 shared keyframes (page-fade-in / dp-slide-in / hint-pulse / orbit).
import '../src/components/animations.css';
// P5 — 44px hit-area expanders for CommandBar / NavRail icon buttons.
import '../src/components/shell-chrome.css';

import { lazy, StrictMode, Suspense, useMemo, type ComponentType } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { ProgressProvider } from '../src/progress';
import { preloadLocale } from '../src/i18n/lazyLocales';
import { ToastViewport } from '../src/components/ToastViewport';
import Gallery from './Gallery';
import { PageLoadBoundary } from './components/PageLoadBoundary';
import { PageLoading } from './components/PageLoading';
import { resolveLearnerId } from './hooks/localLearnerId';
import { readLearningLocale } from './learning/learningLocale';
import { LESSONS, type Lesson } from './lessonManifest';
import { recoverFromStaleChunks } from './preloadRecovery';

// Only the gallery (the home page) is in the entry. Every other page's code
// loads when its route is first opened, so a phone on a slow network does not
// download ~120 lessons to show the catalogue.
const CoursePage = lazy(() => import('./course/CoursePage'));
const ExamPage = lazy(() => import('./course/ExamPage'));
const PathPage = lazy(() => import('./course/PathPage'));
const ExerciseHub = lazy(() => import('./exercises/ExerciseHub'));
const ExercisePage = lazy(() => import('./exercises/ExercisePage'));
const LevelPage = lazy(() => import('./exercises/LevelPage'));
const PlacementPage = lazy(() => import('./exercises/PlacementPage'));
const ReportPage = lazy(() => import('./exercises/ReportPage'));
const PacketHub = lazy(() =>
  import('./exercises/packet/PacketPages').then((m) => ({ default: m.PacketHub })),
);
const PacketLevelPage = lazy(() =>
  import('./exercises/packet/PacketPages').then((m) => ({ default: m.PacketLevelPage })),
);
const PacketExercisePage = lazy(() =>
  import('./exercises/packet/PacketPages').then((m) => ({ default: m.PacketExercisePage })),
);
const CompareDemo = lazy(() => import('./compare/CompareDemo'));

/** Every lesson's page, found by the module the manifest names for it and loaded on first visit. */
const PAGES = import.meta.glob<{ default: ComponentType }>('./*/*Demo.tsx');

function pageOf(lesson: Lesson): ComponentType {
  const load = PAGES[`${lesson.module}.tsx`];
  if (!load) throw new Error(`No page for the lesson at ${lesson.path}`);
  return lazy(load);
}

const LESSON_ROUTES = (LESSONS as readonly Lesson[]).map((lesson) => ({
  path: lesson.path,
  Page: pageOf(lesson),
}));

// A tab left open across a deploy asks for chunks that are gone: reload once.
recoverFromStaleChunks({
  target: window,
  storage: (() => {
    try {
      return window.sessionStorage;
    } catch {
      return null;
    }
  })(),
  reload: () => window.location.reload(),
  now: () => Date.now(),
});

const root = document.getElementById('root');
if (!root) throw new Error('Root element not found');

function DemoRoutes() {
  const location = useLocation();
  const explicitLearnerId = new URLSearchParams(location.search).get('learnerId');
  // Without `?learnerId=` the app records under an id it keeps for this
  // browser, so a first-time learner's progress counts; with no storage,
  // progress stays off exactly as before.
  const learnerId = useMemo(() => resolveLearnerId(explicitLearnerId), [explicitLearnerId]);

  return (
    <ProgressProvider learnerId={learnerId}>
      <PageLoadBoundary key={location.pathname}>
        <Suspense fallback={<PageLoading />}>
          <Routes>
            <Route path="/" element={<Gallery />} />
            <Route path="/course" element={<CoursePage />} />
            <Route path="/course/exam" element={<ExamPage />} />
            <Route path="/course/exam/:stage" element={<ExamPage />} />
            <Route path="/course/exam/:stage/:part" element={<ExamPage />} />
            <Route path="/path" element={<PathPage />} />
            <Route path="/exercises" element={<ExerciseHub />} />
            <Route path="/exercises/level/:level" element={<LevelPage />} />
            <Route path="/exercises/do/:exerciseId" element={<ExercisePage />} />
            <Route path="/exercises/placement" element={<PlacementPage />} />
            <Route path="/exercises/report" element={<ReportPage />} />
            <Route path="/exercises/packet" element={<PacketHub />} />
            <Route path="/exercises/packet/level/:level" element={<PacketLevelPage />} />
            <Route path="/exercises/packet/do/:exerciseId" element={<PacketExercisePage />} />
            <Route path="/compare/:left/:right" element={<CompareDemo />} />
            {LESSON_ROUTES.map(({ path, Page }) => (
              <Route key={path} path={path} element={<Page />} />
            ))}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </PageLoadBoundary>
      <ToastViewport />
    </ProgressProvider>
  );
}

const start = () => {
  createRoot(root).render(
    <StrictMode>
      <HashRouter>
        <DemoRoutes />
      </HashRouter>
    </StrictMode>,
  );
};

// A learner who chose Japanese gets the Japanese words before the first paint,
// so the page never shows an English frame first (REQ-356). Everyone else
// starts at once and loads them only if they switch.
if (readLearningLocale() === 'ja') void preloadLocale('ja').then(start);
else start();
