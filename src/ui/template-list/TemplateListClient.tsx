'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useState, type CSSProperties } from 'react';
import type { ImageRef, ReferenceRequirement } from '@/modules/content/types';
import type { FeedTemplate } from '@/modules/feed/types';
import { getImage } from '@/modules/media';
import { FavoriteButton } from '@/ui/favorites/FavoriteButton';
import { textDirection } from '@/ui/prompt-detail/language';
import styles from './TemplateList.module.css';

export type TemplateListItem = {
  id: string;
  path: string;
  title: string;
  description: string;
  locale: string;
  promptLanguage: string;
  currentVersion: string;
  fieldCount: number;
  referenceImage: ReferenceRequirement;
  referenceCount: number;
  cover: ImageRef | null;
  excerpt: FeedTemplate['excerpt'];
};

type ModeFilter = 'all' | 'text' | 'single' | 'multi';

function matchesMode(item: TemplateListItem, mode: ModeFilter): boolean {
  if (mode === 'all') return true;
  if (mode === 'text') return item.referenceImage === 'none';
  if (mode === 'single') return item.referenceImage !== 'none' && item.referenceCount <= 1;
  return item.referenceImage !== 'none' && item.referenceCount > 1;
}

export function TemplateListClient({ items }: { items: readonly TemplateListItem[] }) {
  const t = useTranslations('templates.list');
  const d = useTranslations('detail.template');
  const f = useTranslations('favorites');
  const p = useTranslations('primitives.media');
  const [mode, setMode] = useState<ModeFilter>('all');

  const counts = {
    all: items.length,
    text: items.filter((item) => matchesMode(item, 'text')).length,
    single: items.filter((item) => matchesMode(item, 'single')).length,
    multi: items.filter((item) => matchesMode(item, 'multi')).length,
  };
  const visible = items.filter((item) => matchesMode(item, mode));

  const tabs: { id: ModeFilter; label: string; count: number }[] = [
    { id: 'all', label: t('filters.all'), count: counts.all },
    { id: 'text', label: t('filters.textOnly'), count: counts.text },
    { id: 'single', label: t('filters.singleEdit'), count: counts.single },
    { id: 'multi', label: t('filters.multiSeries'), count: counts.multi },
  ];

  return (
    <>
      <div className={styles.filters} role="group" aria-label={t('filters.label')} data-template-filters="">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={styles.filterChip}
            aria-pressed={mode === tab.id}
            data-mode={tab.id}
            onClick={() => setMode(tab.id)}
          >
            <span>{tab.label}</span>
            <span className={styles.filterCount}>{tab.count}</span>
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <p className={styles.empty}>{t('filters.emptyFiltered')}</p>
      ) : (
        <ul className={styles.list}>
          {visible.map((template) => {
            const img = template.cover && getImage(template.cover, 'card');
            return (
              <li key={template.id}>
                <article className={styles.card} data-entry={template.id} data-ref-mode={template.referenceImage}>
                  <Link href={template.path} prefetch={false} className={styles.link}>
                    {img && (
                      <span
                        className={styles.frame}
                        style={{ '--w': img.width, '--h': img.height, background: img.placeholder } as CSSProperties}
                      >
                        <img
                          src={img.src}
                          srcSet={img.srcSet}
                          sizes="(min-width: 768px) 30vw, 90vw"
                          width={img.width}
                          height={img.height}
                          alt=""
                          loading="lazy"
                          decoding="async"
                        />
                      </span>
                    )}
                    <h2 className={styles.cardTitle}>{template.title}</h2>
                  </Link>
                  <p className={styles.cardMeta}>
                    <span>
                      {[
                        d('version', { version: template.currentVersion }),
                        t('fields', { count: template.fieldCount }),
                      ].join(' · ')}
                    </span>
                    {template.referenceImage === 'required' && (
                      <span className={styles.refBadge} data-ref-badge="">
                        {p('refBadge', { count: Math.max(template.referenceCount, 1) })}
                      </span>
                    )}
                  </p>
                  <p
                    className={styles.description}
                    data-template-summary=""
                    lang={template.locale}
                    dir={textDirection(template.locale)}
                  >
                    {template.description}
                  </p>
                  {template.excerpt && (
                    <p
                      data-template-excerpt=""
                      className={styles.excerpt}
                      lang={template.promptLanguage}
                      dir={textDirection(template.promptLanguage)}
                    >
                      {template.excerpt.map((part, i) =>
                        typeof part === 'string' ? (
                          part
                        ) : (
                          <span key={i} className={styles.variable} data-var={part.c}>
                            {part.v}
                          </span>
                        ),
                      )}
                    </p>
                  )}
                  {/* Above the stretched link, in the card's top-end corner (§11.5, §11.8.2). */}
                  <div className={styles.actions}>
                    <FavoriteButton
                      id={template.id}
                      kind="template"
                      title={template.title}
                      labels={{ save: f('save'), saved: f('saved') }}
                    />
                  </div>
                </article>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
