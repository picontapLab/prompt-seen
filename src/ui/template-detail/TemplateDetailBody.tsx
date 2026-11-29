import { LanguageLinks } from '@/ui/navigation/LanguageLinks';
import { languageAttributes } from '@/ui/prompt-detail/language';
import { useTranslations } from 'next-intl';
import type { LocaleEntry } from '@/config';
import type { TemplateDetail } from '@/modules/content/types';
import { paths } from '@/modules/url';
import { FavoriteButton } from '@/ui/favorites/FavoriteButton';
import { Breadcrumb } from '@/ui/navigation/Breadcrumb';
import { templateCrumbs } from '@/ui/prompt-detail/crumbs';
import { ExampleRuns } from '@/ui/prompt-detail/ExampleRuns';
import { languageName } from '@/ui/prompt-detail/language';
import { RelatedRow } from '@/ui/prompt-detail/RelatedRow';
import { SourceInfo } from '@/ui/prompt-detail/SourceInfo';
import { RichText } from '@/ui/rich-text/RichText';
import { TemplateEditor, type EditorModel } from '@/ui/template-editor/TemplateEditor';
import detailStyles from '@/ui/prompt-detail/Detail.module.css';
import styles from './TemplateDetail.module.css';

/**
 * The template detail (design doc §6, §9.1, §11.8.4), rendered from the build's detail model:
 * title and summary, then the example stage beside the steps to use the template, then the usage
 * notes, test prints and work made with it. The working area renders on the server with the
 * default sample, so the initial HTML holds the example images, every field with its label, help
 * and default value, and the default prompt (§3.2, §3.3), produced by the same pure function the
 * browser uses for every edit (§6.3).
 */
export function TemplateDetailBody({
  detail,
  locale,
}: {
  detail: TemplateDetail;
  locale: Pick<LocaleEntry, 'code' | 'pathPrefix' | 'htmlLang'>;
}) {
  const t = useTranslations('detail');
  const f = useTranslations('favorites');
  const k = useTranslations('shortcuts');
  const frameNumber = detail.id.replace(/^t_/, 'T');
  const prefix = locale.pathPrefix;
  const { version } = detail;
  // Only what the editor uses crosses to the browser (§3.5): not the notes, prints or related work.
  const model: EditorModel = {
    templateId: detail.id,
    slug: detail.slug,
    path: detail.path,
    title: detail.title,
    promptLanguage: detail.promptLanguage,
    version: { id: version.id, body: version.body, fields: version.fields, samples: version.samples },
    cover: detail.cover,
    frameNumber,
    inputInstructions: detail.inputInstructions,
    inputInstructionsLocale: detail.inputInstructionsLocale,
    inputSlots: detail.inputSlots,
    invariants: detail.invariants,
    invariantsLocale: detail.invariantsLocale,
    inspectionChecklist: detail.inspectionChecklist,
    inspectionChecklistLocale: detail.inspectionChecklistLocale,
    // A template that edits the reader's image either declares referenceImage !== 'none' or has reference runs (§5.5).
    needsInput: detail.referenceImage !== 'none' || detail.examples.some((run) => run.references.length > 0),
    examples: detail.examples.flatMap((run) =>
      run.outputs[0]
        ? [
            {
              id: run.id,
              prompt: run.prompt,
              promptLanguage: run.promptLanguage,
              template: run.template,
              notes: run.notes,
              notesLocale: run.notesLocale,
              image: run.outputs[0],
              references: run.references.map((image, index) => ({
                ...image,
                caption: run.referenceLabels?.[index] || image.caption,
              })),
            },
          ]
        : [],
    ),
  };

  return (
    <article className={detailStyles.detail} data-detail="template" data-entry={detail.id}>
      <LanguageLinks links={detail.languageLinks} />
      <div className={styles.top}>
        <Breadcrumb label={t('breadcrumb.label')} items={templateCrumbs(prefix, (key) => t(`breadcrumb.${key}`))} />
        <header className={styles.header}>
          <div className={styles.heading}>
            <h1 {...languageAttributes(detail.localization.contentLocale)} className={detailStyles.title}>
              {detail.title}
            </h1>
            <p {...languageAttributes(detail.localization.contentLocale)} className={detailStyles.summary}>
              {detail.description}
            </p>
          </div>
          <div className={detailStyles.actions}>
            {/* Saving (§11.5) and `S` (§11.10). */}
            <FavoriteButton
              id={detail.id}
              kind="template"
              title={detail.title}
              variant="labelled"
              shortcut
              labels={{ save: f('save'), saved: f('saved') }}
            />
          </div>
        </header>
        <TemplateEditor
          key={`${detail.id}:${version.id}`}
          model={model}
          languageName={languageName(detail.promptLanguage, locale.htmlLang)}
          showLanguageNote={detail.promptLanguage.split('-')[0] !== locale.htmlLang.split('-')[0]}
          barFavorite={
            <FavoriteButton
              id={detail.id}
              kind="template"
              title={detail.title}
              variant="bar"
              labels={{ save: f('save'), saved: f('saved'), saveKey: k('withKey', { action: f('save'), key: 'S' }) }}
            />
          }
        />
      </div>

      <div className={styles.reading}>
        {detail.body.length > 0 && (
          <RichText locale={detail.localization.contentLocale} blocks={detail.body} className={detailStyles.body} />
        )}
        <ExampleRuns
          runs={detail.examples}
          frameNumber={frameNumber}
          currentPrompt={version.defaultPrompt}
          promptLanguage={detail.promptLanguage}
          templates={[detail]}
          currentTemplateId={detail.id}
          thumbnails="card"
          locale={prefix}
        />
        <SourceInfo
          image={detail.cover}
          images={detail.examples.flatMap((run) => run.outputs)}
          references={detail.examples.flatMap((run) => run.references)}
          localePrefix={prefix}
        />
      </div>

      <div className={detailStyles.related}>
        <RelatedRow
          heading={t('template.examples')}
          items={detail.relatedPrompts.map((x) => ({
            href: paths.prompt(prefix, x.slug),
            title: x.title,
            image: x.cover,
            meta: x.frameNumber,
          }))}
        />
      </div>
    </article>
  );
}
