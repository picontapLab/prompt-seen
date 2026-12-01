'use client';

import { useCallback, useId, useState } from 'react';
import { useTranslations } from 'next-intl';
import type { ExampleRunView, ImageRef } from '@/modules/content/types';
import { AnnotationProvider, useAnnotations } from '@/ui/annotation/AnnotationProvider';
import { FilmStrip } from '@/ui/brand/FilmStrip';
import { CopyButton } from '@/ui/feedback/CopyButton';
import { SegmentedControl } from '@/ui/primitives/SegmentedControl';
import { CompareFrame } from '@/ui/template-editor/CompareFrame';
import { stageMode } from '@/ui/template-editor/stage';
import { ImageStage } from './ImageStage';
import styles from './Detail.module.css';

type Run = Pick<
  ExampleRunView,
  | 'id'
  | 'outputs'
  | 'references'
  | 'referenceLabels'
  | 'referenceLabelLocales'
  | 'prompt'
  | 'promptLanguage'
  | 'model'
  | 'template'
>;

/** Keep the selected run's inputs, output and immutable prompt together. */
export function RecordedShowcase({
  runs,
  defaultId,
  cover,
  currentPrompt,
  promptLanguage,
  frameNumber,
  siteName,
  preview,
}: {
  runs: readonly Run[];
  defaultId?: string;
  cover: ImageRef;
  currentPrompt: string;
  promptLanguage: string;
  frameNumber: string;
  siteName: string;
  preview?: string;
}) {
  const t = useTranslations('detail');
  const id = useId();
  const [selected, setSelected] = useState(defaultId);
  const [compareView, setCompareView] = useState<'slider' | 'pair'>('slider');
  // The run whose slider could not load a picture: it is shown side by side, where the stage
  // says so and offers a retry (§11.8.3 图片加载失败显示重试).
  const [sliderFailed, setSliderFailed] = useState<string | null>(null);
  const annotations = useAnnotations();
  const run = runs.find((item) => item.id === selected);
  const isDefault = selected === defaultId;
  const images = run?.outputs.length ? run.outputs : [cover];
  const primaryOutput = images[0] ?? cover;
  const showsCover = primaryOutput.assetId === cover.assetId;
  const references = run?.references ?? [];
  const labelledReferences = references.map((image, index) => ({
    ...image,
    caption: run?.referenceLabels?.[index] || image.caption,
    captionLocale: run?.referenceLabels?.[index] ? run?.referenceLabelLocales?.[index] : image.captionLocale,
  }));
  const mode = stageMode(primaryOutput, labelledReferences);
  // The lettered regions are drawn on the image stage (§11.1.9). The slider has no place for them,
  // so an annotated work is shown side by side, where pointing at a phrase still frames its region.
  const annotated = showsCover && !primaryOutput.animation && (annotations?.annotations.length ?? 0) > 0;
  const sliderKey = selected ?? 'default';
  const canSlider =
    mode === 'compare' &&
    images.length === 1 &&
    labelledReferences.length === 1 &&
    !annotated &&
    sliderFailed !== sliderKey;
  const beforeImage = labelledReferences[0];
  const onSliderError = useCallback(() => setSliderFailed(sliderKey), [sliderKey]);

  const outputStage = (
    <ImageStage
      images={images}
      startPrint={frameNumber}
      endPrint={`${siteName.toUpperCase()} 400`}
      sizes={references.length > 0 ? '(min-width: 1024px) 36vw, 100vw' : '(min-width: 1024px) 58vw, 100vw'}
      preview={showsCover ? preview : undefined}
      annotationsEnabled={showsCover}
    />
  );

  const referenceStage = labelledReferences.length > 0 && (
    <AnnotationProvider key={selected} annotations={[]}>
      <section className={styles.referenceStage} aria-label={t('examples.references')} data-stage-before="">
        <h2 className={styles.sectionHeading}>{t('examples.references')}</h2>
        <ImageStage
          priority={false}
          images={labelledReferences}
          startPrint={frameNumber}
          endPrint={t('stage.before')}
          sizes="(min-width: 1024px) 28vw, 100vw"
        />
      </section>
    </AnnotationProvider>
  );

  return (
    <div
      className={`${styles.media} ${references.length ? styles.withReferences : ''}`}
      data-recorded-showcase=""
      data-stage-mode={mode}
    >
      {runs.length > 1 && (
        <label className={styles.runChooser}>
          <span>{t('examples.selectRun')}</span>
          <select value={selected ?? ''} onChange={(event) => setSelected(event.target.value)}>
            {!defaultId && <option value="">{t('examples.cover')}</option>}
            {runs.map((item, index) => {
              const sampleTag = item.template?.sample;
              return (
                <option key={item.id} value={item.id}>
                  {frameNumber}-{String.fromCharCode(65 + index)}
                  {sampleTag ? ` · ${sampleTag}` : ''} ·{' '}
                  {t(item.id === defaultId ? 'examples.displayRun' : 'examples.variant')}
                </option>
              );
            })}
          </select>
        </label>
      )}

      {canSlider && beforeImage && (
        <div className={styles.compareTools}>
          <SegmentedControl
            label={t('stage.view')}
            labelHidden
            segments={[
              { id: 'slider', label: t('stage.viewSlider') },
              { id: 'pair', label: t('stage.viewPair') },
            ]}
            value={compareView}
            onChange={setCompareView}
          />
        </div>
      )}

      {canSlider && beforeImage && compareView === 'slider' ? (
        <div key={`${selected ?? 'default'}-slider`} className={styles.compareFrameWrap}>
          <FilmStrip startPrint={frameNumber} endPrint={`${siteName.toUpperCase()} 400`}>
            <CompareFrame
              key={run?.id ?? 'default'}
              before={beforeImage}
              after={primaryOutput}
              sizes="(min-width: 1024px) 58vw, 100vw"
              labels={{
                before: t('stage.before'),
                after: t('stage.after'),
                slider: t('stage.compare'),
                value: (percent) => t('stage.compareValue', { percent }),
              }}
              onLoadError={onSliderError}
            />
          </FilmStrip>
        </div>
      ) : references.length > 0 ? (
        <div
          key={`${selected ?? 'default'}-pair`}
          className={canSlider ? styles.comparisonPair : styles.comparison}
          data-stage-comparison=""
        >
          {referenceStage}
          <section className={styles.outputStage} aria-label={t('examples.outputs')} data-stage-after="">
            <h2 className={styles.sectionHeading}>{t('stage.after')}</h2>
            {outputStage}
          </section>
        </div>
      ) : (
        <div key={selected ?? 'default'}>{outputStage}</div>
      )}

      {run && !isDefault && run.model.displayName && (
        <p className={styles.runNotes}>
          {t('examples.model')} · <bdi dir="ltr">{run.model.displayName}</bdi>
        </p>
      )}
      {run &&
        (!isDefault ||
          run.prompt !== currentPrompt ||
          (run.promptLanguage && run.promptLanguage !== promptLanguage)) && (
          <details className={styles.runPrompt}>
            <summary>{t('examples.promptUsed')}</summary>
            <p id={`${id}-snapshot`} lang={run.promptLanguage ?? undefined} dir="auto">
              {run.prompt}
            </p>
            <CopyButton
              text={run.prompt}
              selectOnFailId={`${id}-snapshot`}
              labels={{
                copy: t('copy.label'),
                done: t('copy.done'),
                failed: t('copy.failed'),
                failedHint: t('copy.failedHint'),
              }}
            />
          </details>
        )}
    </div>
  );
}
