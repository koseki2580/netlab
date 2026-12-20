import type React from 'react';
import { ProgressBadge } from '../../src/components/progress/ProgressBadge';
import { useOptionalProgress } from '../../src/progress';
import type { NetlabAudience } from '../../src/theme';
import { getDemoIcon } from './demoIcons';
import './DemoCard.css';
import { useGalleryLocale, useT } from '../localeContext';
import { lessonTagLabel } from '../lessonManifest';

/** The three levels as a reader meets them on a card. */
const DIFFICULTY_BADGE: Record<
  'beginner' | 'intermediate' | 'advanced',
  (t: (en: string, ja: string) => string) => string
> = {
  beginner: (t) => t('Beginner', 'はじめて'),
  intermediate: (t) => t('Intermediate', '慣れてきた'),
  advanced: (t) => t('Advanced', '詳しく'),
};

interface DemoCardData {
  path: string;
  title: string;
  desc: string;
  meta?: {
    difficulty: 'beginner' | 'intermediate' | 'advanced';
    tags?: string[];
  };
}

interface Category {
  id: string;
  label: string;
  color: string;
  demos: DemoCardData[];
}

type Difficulty = 'beginner' | 'intermediate' | 'advanced';

function getCardBackground(color: string) {
  return `linear-gradient(180deg, color-mix(in srgb, ${color} 11%, var(--netlab-bg-surface)) 0%, color-mix(in srgb, var(--netlab-bg-surface) 82%, var(--netlab-bg-primary)) 34%, color-mix(in srgb, ${color} 4%, var(--netlab-bg-primary)) 100%)`;
}

function getCardBorderColor(color: string) {
  return `color-mix(in srgb, ${color} 24%, var(--netlab-learning-surface-border))`;
}

/**
 * Q10 — audience-aware density. Learner cards are looser with a larger title
 * and tags stacked below; pro cards are denser with the tags beside the title.
 * Returned as CSS vars the `.nl-demo-card` class and its parts consume.
 */
function cardDensityVars(audience: NetlabAudience): React.CSSProperties {
  return audience === 'learner'
    ? ({
        '--demo-card-title': '18px',
        '--demo-card-desc': '13px',
        '--demo-card-pad': '20px',
        '--demo-card-meta-dir': 'column',
        '--demo-card-meta-align': 'flex-start',
      } as React.CSSProperties)
    : ({
        '--demo-card-title': '14px',
        '--demo-card-desc': '12px',
        '--demo-card-pad': '14px',
        '--demo-card-meta-dir': 'row',
        '--demo-card-meta-align': 'center',
      } as React.CSSProperties);
}

/** A tag chip; its colours come from its kind (DemoCard.css). */
function Tag({ label, kind }: { label: string; kind: Difficulty | 'layer' | 'proto' }) {
  return <span className={`nl-demo-card__tag nl-demo-card__tag--${kind}`}>{label}</span>;
}

/**
 * The class of a card's action link. Its colour is an accent the link names
 * (`nl-demo-card__action--<accent>`); the card's own "Open" takes the
 * category's colour. Learner cards lead with one filled action and keep the
 * rest as quiet links; pro cards keep every action as an equal chip.
 */
function actionClass(kind: 'primary' | 'chip' | 'quiet', accent: string): string {
  return `nl-demo-card__${kind} nl-demo-card__action--${accent}`;
}

interface DemoCardProps {
  demo: DemoCardData;
  category: Category;
  tutorialHref: string | null;
  sandboxHref: string | null;
  assessmentHref: string | null;
  /** `/compare/...` route when this scenario has a topology-group sibling (M4). */
  compareHref?: string | null;
  progressTargetId?: string;
  /** Audience axis (Q10) — drives card density. Defaults to `pro`. */
  audience?: NetlabAudience;
}

export function DemoCard({
  demo,
  category,
  tutorialHref,
  sandboxHref,
  assessmentHref,
  compareHref,
  progressTargetId,
  audience = 'pro',
}: DemoCardProps) {
  const t = useT();
  const locale = useGalleryLocale();
  const difficulty = demo.meta?.difficulty;
  const tags = demo.meta?.tags ?? [];
  const [layerTag, ...protoTags] = tags;
  const progress = useOptionalProgress();
  // A badge on every card saying "not done" is fifty-two labels of noise on a
  // first visit; a card says something only once there is something to say.
  const showProgressBadge = Boolean(progressTargetId && progress.isCompleted(progressTargetId));
  const learner = audience === 'learner';
  const secondary = (accent: string) => actionClass(learner ? 'quiet' : 'chip', accent);

  // Every part's look is a class (DemoCard.css): a hundred cards each setting
  // some eighty inline style properties was the largest part of rendering the
  // home page (REQ-566). Only the category's colour and the audience's sizes
  // ride in, as custom properties on the card.
  return (
    <div
      className="nl-demo-card"
      data-testid="gallery-card"
      style={{
        ...cardDensityVars(audience),
        // Learning-surface card: bg/border/hover-border feed the CSS class so
        // the resting shadow is constant and only border-color + translateY
        // animate (Q6). The per-category accent rides in via these vars.
        ['--demo-card-bg' as string]: getCardBackground(category.color),
        ['--demo-card-border' as string]: getCardBorderColor(category.color),
        ['--demo-card-border-hover' as string]: category.color,
        ['--demo-card-accent' as string]: category.color,
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <div className="nl-demo-card__icon">{getDemoIcon(demo.path)}</div>

      {/* Title + tags — stacked (learner) or inline (pro) via --demo-card-meta-dir */}
      <div className="nl-demo-card__meta">
        {/* A card title is a heading under its category's h2 (REQ-559). */}
        <h3 className="nl-demo-card__title">{demo.title}</h3>

        {(difficulty || layerTag || protoTags.length > 0) && (
          <div className="nl-demo-card__tags">
            {difficulty && <Tag label={DIFFICULTY_BADGE[difficulty](t)} kind={difficulty} />}
            {layerTag && <Tag label={lessonTagLabel(layerTag, locale)} kind="layer" />}
            {protoTags.map((tag) => (
              <Tag key={tag} label={lessonTagLabel(tag, locale)} kind="proto" />
            ))}
            {showProgressBadge && progressTargetId && <ProgressBadge targetId={progressTargetId} />}
          </div>
        )}
      </div>

      <div className="nl-demo-card__desc">{demo.desc}</div>

      <div className="nl-demo-card__foot">
        {/* Plain links to the hash routes rather than router <Link>s: the same
            href and the same navigation, without a router hook per card on a
            page that renders a hundred of them (REQ-566). */}
        <a
          href={`#${demo.path}`}
          data-testid="gallery-card-open"
          className={actionClass(learner ? 'primary' : 'chip', 'category')}
        >
          {t('Open →', '開く →')}
        </a>
        {learner && (compareHref || sandboxHref || tutorialHref || assessmentHref) && (
          <span className="nl-demo-card__or">{t('or:', 'ほかに:')}</span>
        )}
        {compareHref && (
          <a
            href={`#${compareHref}`}
            data-testid="gallery-compare-link"
            className={secondary('blue')}
          >
            {t('Compare ⇄', '比べる ⇄')}
          </a>
        )}
        {sandboxHref && (
          <a
            href={sandboxHref}
            data-testid="gallery-card-secondary"
            className={secondary('yellow')}
          >
            {t('Sandbox →', 'いじる →')}
          </a>
        )}
        {tutorialHref && (
          <a href={tutorialHref} data-testid="gallery-card-secondary" className={secondary('cyan')}>
            {t('Tutorial →', '手順つき →')}
          </a>
        )}
        {assessmentHref && (
          <a
            href={assessmentHref}
            data-testid="gallery-assessment-link"
            className={secondary('green')}
          >
            {t('Assessment →', '力だめし →')}
          </a>
        )}
      </div>
    </div>
  );
}
