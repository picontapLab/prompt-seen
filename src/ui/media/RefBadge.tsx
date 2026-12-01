import { ImageUp } from 'lucide-react';
import { useTranslations } from 'next-intl';
import styles from './GifBadge.module.css';

/**
 * How many pictures of the reader's own a prompt works on ("2 input photos"), for a badge over a
 * picture. In a host too narrow for the label (`gifBadgeHost`, `gifBadgeViewportHost`: the frame
 * of a small card) it shows an upload mark and the number, so it never reaches past the card; the
 * whole label stays for assistive technology.
 */
export function RefBadge({ count, className }: { count: number; className?: string }) {
  const t = useTranslations('primitives.media');
  return (
    <span className={className} data-ref-badge="">
      <span className={styles.full}>{t('refBadge', { count })}</span>
      <span className={`${styles.short} ${styles.count}`} aria-hidden="true">
        <ImageUp aria-hidden="true" /> {count}
      </span>
    </span>
  );
}
