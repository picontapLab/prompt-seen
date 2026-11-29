import { isAggregateIndexable } from '@/modules/seo/indexing';
import 'server-only';
import { getTranslations } from 'next-intl/server';
import { builtLocales, type LocaleEntry } from '@/config';
import { ClientMessages } from '@/i18n/client-messages';
import { getDetailModel, listEntries } from '@/modules/content';
import type { TemplateSummary } from '@/modules/content/types';
import { toFeedTemplate } from '@/modules/feed/compose';
import { collectionStructuredData, pageMetadata } from '@/modules/seo';
import { paths } from '@/modules/url';
import { ExpandableIntro } from '@/ui/gallery/ExpandableIntro';
import { TemplateListClient, type TemplateListItem } from './TemplateListClient';
import styles from './TemplateList.module.css';

const templatesOf = (code: string): TemplateSummary[] => listEntries({ locale: code, kind: 'template' });

/** Metadata of /{locale}/templates/ (§9.3): hreflang for the locales that have templates too. */
export async function templateListMetadata(locale: LocaleEntry) {
  const t = await getTranslations({ locale: locale.code, namespace: 'templates.list' });
  return pageMetadata({
    path: paths.templates(locale.pathPrefix),
    locale,
    title: t('documentTitle'),
    description: t('description'),
    noindex: !isAggregateIndexable(locale, templatesOf(locale.code)),
    alternates: builtLocales
      .filter((l) => isAggregateIndexable(l, templatesOf(l.code)))
      .map((l) => ({ locale: l.code, path: paths.templates(l.pathPrefix) })),
  });
}

/** CollectionPage with the templates as an ItemList, in the order the page shows them (§9.6). */
export async function templateListStructuredData(locale: LocaleEntry) {
  const t = await getTranslations({ locale: locale.code, namespace: 'templates.list' });
  return collectionStructuredData({
    path: paths.templates(locale.pathPrefix),
    locale,
    name: t('title'),
    description: t('description'),
    indexable: isAggregateIndexable(locale, templatesOf(locale.code)),
    items: templatesOf(locale.code).map((x) => ({ path: x.path, name: x.title })),
  });
}

/**
 * The template list at /{locale}/templates/ (design doc §9.1, §11.8): each template with the
 * image of its default sample at its own ratio, localized uses, and same-language prompt excerpts
 * with every blank in its field's variable colour, so "fill in the blanks" reads before opening
 * one (§11.8.1 模板). Image and title are the card's one link (§11.7), stretched over the card.
 */
export async function TemplateList({ locale }: { locale: LocaleEntry }) {
  const t = await getTranslations({ locale: locale.code, namespace: 'templates.list' });
  const templates = templatesOf(locale.code);
  const items: TemplateListItem[] = templates.flatMap((template) => {
    const preview = toFeedTemplate(template, getDetailModel('template', template.id, locale.code));
    if (!preview) return [];
    return [
      {
        id: template.id,
        path: template.path,
        title: template.title,
        description: template.description,
        locale: template.locale,
        promptLanguage: template.promptLanguage,
        currentVersion: template.currentVersion,
        fieldCount: template.fieldCount,
        referenceImage: template.referenceImage ?? 'none',
        referenceCount: template.referenceCount ?? 0,
        cover: template.cover,
        excerpt: preview.excerpt,
      },
    ];
  });

  return (
    <div className="container" data-page="template-list">
      <header className={styles.head}>
        <div className={styles.titles}>
          <h1 className={styles.title}>{t('title')}</h1>
          <ExpandableIntro text={t('intro')} more={t('introMore')} less={t('introLess')} />
        </div>
        <p className={styles.meta}>{t('count', { count: items.length })}</p>
      </header>

      {items.length === 0 ? (
        <p className={styles.empty}>{t('empty')}</p>
      ) : (
        <ClientMessages locale={locale.code} namespaces={['templates', 'detail', 'favorites']}>
          <TemplateListClient items={items} />
        </ClientMessages>
      )}
    </div>
  );
}
