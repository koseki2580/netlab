import { Link } from 'react-router-dom';
import { checkpointAfter, checkpointWords } from '../../course/nextOnPath';
import { checkpointPath, type Checkpoint } from '../../course/stages';
import { useGalleryLocale, useT } from '../../localeContext';
import { LINK } from './styles';

/** Under a cleared level: what its stage of the learning path asks for next (REQ-673). */
export function NextOnPath({ after, testId }: { after: Checkpoint; testId: string }) {
  const t = useT();
  const locale = useGalleryLocale();
  const next = checkpointAfter(after);
  if (!next) return null;
  return (
    <p style={{ margin: 0, lineHeight: 1.6 }}>
      {t(`Next, in stage ${next.stage}: `, `つぎは、ステージ ${next.stage} の：`)}
      <Link
        to={checkpointPath(next.checkpoint)}
        data-testid={testId}
        style={{ ...LINK, display: 'inline-flex', alignItems: 'center', minHeight: 44 }}
      >
        {checkpointWords(next.checkpoint)[locale]} →
      </Link>
    </p>
  );
}
