'use client';

import { Copy, Download, Link2, RotateCcw } from 'lucide-react';
import { useTranslations } from 'next-intl';
import {
  lazy,
  Suspense,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from 'react';
import type {
  ExampleRunView,
  ImageRef,
  InputSlotView,
  LocalizedField,
  TemplateSample,
} from '@/modules/content/types';
import { matchingExample } from '@/modules/template/examples';
import { graphemeLength, renderTemplate, type FieldError, type FieldValues } from '@/modules/template';
import { absoluteUrl } from '@/modules/url';
import { ShareButton } from '@/ui/feedback/ShareButton';
import { languageAttributes } from '@/ui/prompt-detail/language';
import { MobileActionBar } from '@/ui/prompt-detail/MobileActionBar';
import { PromptSheet } from '@/ui/prompt-detail/PromptSheet';
import { Button } from '@/ui/primitives/Button';
import { SegmentedControl } from '@/ui/primitives/SegmentedControl';
import { TextField } from '@/ui/primitives/TextField';
import { showToast } from '@/ui/primitives/toast-queue';
import { IsolatedMessage } from '@/ui/rich-text/IsolatedMessage';
import { browserStorage, draftKey, readDraft, removeDraft, writeDraft } from './draft';
import { editorReducer, initialEditorState, visibleErrors, type EditorState } from './editor-state';
import { AspectRatioPicker, SwatchPicker } from './Pickers';
import { decodeShare, encodeShare } from './share';
import { sampleRuns } from './stage';
import { TemplateStage } from './TemplateStage';
import { TokenInput } from './TokenInput';
import {
  completeValues,
  controlFor,
  fieldsWithErrors,
  groupFields,
  necessityMarker,
  sameValues,
  sampleValues,
  varColor,
} from './values';
import styles from './TemplateEditor.module.css';

// Only fields with more than four plain options use a select (controlFor), and its React Aria list
// box and popover code is the largest part of the editor. It loads with the first such field: the
// server renders it into the page as usual, and it hydrates once its code is in (§16.4).
const Select = lazy(() => import('@/ui/primitives/Select').then((m) => ({ default: m.Select })));

/** What the editor needs from the template detail; plain data, so the page passes only this. */
export type EditorModel = {
  templateId: string;
  slug: string;
  /** Internal path of the template page; the share link is its canonical address plus the values. */
  path: string;
  title: string;
  promptLanguage: string;
  version: { id: string; body: string; fields: LocalizedField[]; samples: TemplateSample[] };
  /** Image of the default sample (§11.8.4 示例图说明). */
  cover: ImageRef | null;
  /** Edge print of the example stage, e.g. "T076" (§11.1.9). */
  frameNumber?: string;
  /** How to use the prompt, e.g. which photo to upload first (§11.8.4 使用步骤). */
  inputInstructions?: string | null;
  inputInstructionsLocale?: string | null;
  inputSlots?: InputSlotView[];
  invariants?: string | null;
  invariantsLocale?: string | null;
  inspectionChecklist?: string | null;
  inspectionChecklistLocale?: string | null;
  /** True when the prompt works on an image of the reader's own: the steps start with it. */
  needsInput?: boolean;
  examples?: (Pick<ExampleRunView, 'id' | 'prompt' | 'promptLanguage' | 'template' | 'notes' | 'notesLocale'> & {
    image: ImageRef;
    references: ImageRef[];
  })[];
};

export type TemplateEditorProps = {
  model: EditorModel;
  /** The prompt language's name in the page language, and whether to explain it (§11.8.3). */
  languageName: string;
  showLanguageNote: boolean;
  /** The save button for the phone action bar, rendered by the page (§11.8.4 移动端). */
  barFavorite?: ReactNode;
};

/** Debounce for draft writes (§11.6.2): typing never waits on storage. */
const SAVE_DELAY = 400;

const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  (window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
    document.documentElement.dataset.motion === 'reduce');

/** Where focus goes in a field, in order of preference: its text input, the checked option or the selected segment. */
const FOCUS_ORDER = [
  'input:not([type=hidden]):not([type=radio])',
  'textarea',
  'input[type=radio]:checked',
  '[role=radio][aria-checked=true]',
  'button',
];

function focusTarget(shell: HTMLElement): HTMLElement | null {
  for (const selector of FOCUS_ORDER) {
    const el = shell.querySelector<HTMLElement>(selector);
    if (el) return el;
  }
  return null;
}

/** Height of the sticky header, in pixels: what scrolling must keep clear at the top. */
const navHeight = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--nav-height')) || 0;

/**
 * Brings a variable of the preview into view without losing the field being edited: the page
 * moves by the least that shows the variable, and not at all when that would push the field
 * under the header or off the bottom (§11.8.4 双向定位).
 */
function revealVariable(segment: HTMLElement, shell: HTMLElement) {
  const margin = 16;
  const top = navHeight() + margin;
  const bottom = window.innerHeight - margin;
  const s = segment.getBoundingClientRect();
  const f = shell.getBoundingClientRect();
  const by = s.bottom > bottom ? s.bottom - bottom : s.top < top ? s.top - top : 0;
  if (by === 0 || f.top - by < top || f.bottom - by > bottom) return;
  window.scrollBy({ top: by, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
}

/**
 * The template page's working area (design doc §11.4, §11.8.4): the example stage on one side,
 * and on the other the steps to use the template: what to have ready, the fields, and the live
 * prompt with copy. The prompt is rendered on every render by the same pure function as the
 * build (§6.3), so the preview, the copied text and the downloaded file are one string, and none
 * can lag behind the values (§11.6.4). The first render uses the default sample, as the HTML
 * does; a shared link or a saved draft is applied after hydration (§11.6.3).
 */
export function TemplateEditor({ model, languageName, showLanguageNote, barFavorite }: TemplateEditorProps) {
  const t = useTranslations('templates.editor');
  const d = useTranslations('detail');
  const k = useTranslations('shortcuts');
  const id = useId();
  const { version } = model;
  const fields = version.fields;
  const spec = useMemo(() => ({ body: version.body, fields }), [version.body, fields]);
  const defaults = useMemo(() => sampleValues(fields, version.samples, 0), [fields, version.samples]);
  const key = draftKey(model.templateId, version.id);
  const marker = necessityMarker(fields);
  const groups = useMemo(() => groupFields(fields), [fields]);
  const seriesFields = useMemo(() => fields.filter((f) => f.scope === 'series').map((f) => f.name), [fields]);
  const hasSeries = seriesFields.length > 0 && version.samples.length > 1;

  const [state, dispatch] = useReducer(editorReducer, defaults, initialEditorState);
  const [active, setActive] = useState<string | null>(null);
  /** A sample looked at while the form holds other values: the stage shows it, the form keeps its values. */
  const [picked, setPicked] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const latest = useRef(state);
  const initial = useRef(state);
  const previousDefaults = useRef(defaults);
  const shells = useRef(new Map<string, HTMLElement>());
  const previewId = `${id}-prompt`;
  const copyId = `${id}-copy`;

  useLayoutEffect(() => {
    latest.current = state;
  });

  const result = renderTemplate(spec, state.values);
  const missing = fieldsWithErrors(fields, result.errors);
  const shown = visibleErrors(state, result.errors);

  // --- Text typed before hydration (§12.8-6): React leaves it in the fields while hydrating, but
  // the next render of a controlled field would put the first render's value back. Take it in
  // before anything renders again; it also wins over a draft or a shared link applied below.
  const typedEarly = useRef<Record<string, string>>({});
  const capturedEarly = useRef(false);
  useLayoutEffect(() => {
    if (capturedEarly.current) return;
    capturedEarly.current = true;
    for (const field of fields) {
      if (field.type !== 'string') continue;
      const el = shells.current
        .get(field.name)
        ?.querySelector<HTMLInputElement | HTMLTextAreaElement>('input, textarea');
      if (el && el.value !== initial.current.values[field.name]) typedEarly.current[field.name] = el.value;
    }
    for (const [name, value] of Object.entries(typedEarly.current)) dispatch({ type: 'edit', field: name, value });
  }, [fields]);

  // Flush before a locale route replaces the editor or its defaults. The delayed save below
  // still handles typing; a quick language switch must not discard the final edit.
  useLayoutEffect(() => {
    const flush = () => {
      const values = latest.current.values;
      if (values === initial.current.values) return;
      if (sameValues(values, defaults)) removeDraft(browserStorage(), key);
      else writeDraft(browserStorage(), key, values);
    };
    window.addEventListener('pagehide', flush);
    return () => {
      flush();
      window.removeEventListener('pagehide', flush);
    };
  }, [defaults, key]);

  // --- After hydration: values from a shared link, else from a draft (§11.6.3, §11.8.4).
  useEffect(() => {
    function fromFragment(): boolean {
      const shared = decodeShare(window.location.hash, fields);
      if (!shared) return false;
      if (shared.version === version.id)
        dispatch({
          type: 'load',
          values: completeValues(fields, shared.values),
          sample: 0,
          notice: { kind: 'shared' },
        });
      else
        dispatch({ type: 'load', values: defaults, sample: 0, notice: { kind: 'mismatch', version: shared.version } });
      // The values now live in the editor (and its draft); a reload must not apply them again.
      const { pathname, search } = window.location;
      window.history.replaceState(window.history.state, '', pathname + search);
      return true;
    }
    if (!fromFragment()) {
      const draft = readDraft(browserStorage(), key, fields);
      if (draft)
        dispatch({ type: 'load', values: draft, notice: sameValues(draft, defaults) ? null : { kind: 'restored' } });
      else if (sameValues(latest.current.values, previousDefaults.current)) {
        initial.current = initialEditorState(defaults);
        dispatch({ type: 'load', values: defaults });
      }
    }
    previousDefaults.current = defaults;
    for (const [name, value] of Object.entries(typedEarly.current)) dispatch({ type: 'edit', field: name, value });
    typedEarly.current = {};
    const onHash = () => fromFragment();
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [defaults, fields, key, version.id]);

  // --- Drafts (§11.6.2): saved shortly after a change; the default sample is no draft. Values
  // that are still the first render's (or put back by a reset) are never written, so opening a
  // link for another version leaves this version's draft alone.
  useEffect(() => {
    if (state.values === initial.current.values) return;
    const timer = setTimeout(() => {
      if (sameValues(state.values, defaults)) removeDraft(browserStorage(), key);
      else writeDraft(browserStorage(), key, state.values);
    }, SAVE_DELAY);
    return () => clearTimeout(timer);
  }, [state.values, defaults, key]);

  // --- The focused field's variables come into view in the preview (§11.8.4 双向定位).
  useEffect(() => {
    if (!active) return;
    const segment = document.querySelector<HTMLElement>(`#${CSS.escape(previewId)} [data-field="${active}"]`);
    const shell = shells.current.get(active);
    if (segment && shell) revealVariable(segment, shell);
  }, [active, previewId]);

  function focusField(name: string) {
    const shell = shells.current.get(name);
    if (!shell) return;
    shell.scrollIntoView({ block: 'center', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
    focusTarget(shell)?.focus({ preventScroll: true });
  }

  /** Copy or download pressed while fields are missing: show every error and go to the first (§11.4). */
  function onBlocked() {
    dispatch({ type: 'reveal' });
    const first = fieldsWithErrors(fields, renderTemplate(spec, latest.current.values).errors)[0];
    if (first) focusField(first);
  }

  /** The prompt for the values at this moment, or null while any is invalid (§11.6.4). */
  const currentPrompt = () => renderTemplate(spec, latest.current.values).text;

  function load(values: FieldValues, sample: number, done: string) {
    const previous: EditorState = latest.current;
    const changed = !sameValues(previous.values, values);
    dispatch({ type: 'load', values, sample });
    if (!changed) return setAnnouncement(done);
    // Replacing what the user typed can be undone (§11.4 重置, §11.7).
    const edited = !sameValues(previous.values, sampleValues(fields, version.samples, previous.sample));
    if (edited)
      showToast({
        title: done,
        action: {
          label: t('undo'),
          onAction: () => dispatch({ type: 'load', values: previous.values, sample: previous.sample }),
        },
      });
    else setAnnouncement(done);
  }

  const reset = () => {
    setPicked(null);
    load(defaults, 0, t('resetDone'));
    removeDraft(browserStorage(), key);
  };
  const loadSample = (index: number, preserveSeries = false) => {
    setPicked(null);
    const nextValues = sampleValues(fields, version.samples, index);
    if (preserveSeries && seriesFields.length > 0) {
      const previous: EditorState = latest.current;
      const merged: FieldValues = { ...nextValues };
      for (const name of seriesFields) {
        if (previous.values[name] !== undefined) merged[name] = previous.values[name];
      }
      dispatch({
        type: 'loadSample',
        values: nextValues,
        sample: index,
        preserveFields: seriesFields,
        notice: { kind: 'seriesKept', sample: index + 1 },
      });
      setAnnouncement(t('series.keptNotice', { n: index + 1 }));
      return;
    }
    load(nextValues, index, t('sampleDone', { n: index + 1, total: version.samples.length }));
  };

  async function copyFullSeries() {
    if (!hasSeries) return;
    const currentValues = latest.current.values;
    const pages: string[] = [];
    for (let i = 0; i < version.samples.length; i++) {
      const values = sampleValues(fields, version.samples, i);
      for (const name of seriesFields) {
        if (currentValues[name] !== undefined) values[name] = currentValues[name];
      }
      const rendered = renderTemplate(spec, values);
      if (!rendered.ok || !rendered.text) {
        onBlocked();
        return;
      }
      pages.push(`[${i + 1}/${version.samples.length}]\n${rendered.text}`);
    }
    const payload = pages.join('\n\n---\n\n');
    try {
      await navigator.clipboard.writeText(payload);
      const done = t('series.copiedSeries', { count: pages.length });
      setCopied(true);
      showToast({ title: done });
      setAnnouncement(done);
    } catch {
      showToast({ title: d('copy.failed') });
    }
  }

  function download() {
    const text = currentPrompt();
    if (text === null) return onBlocked();
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${model.slug}-${version.id}.txt`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setAnnouncement(t('downloaded'));
  }

  /** A press on a variable in the preview focuses its field, unless text is being selected. */
  function onPreviewClick(event: MouseEvent<HTMLElement>) {
    const segment = (event.target as Element).closest<HTMLElement>('[data-field]');
    if (!segment || !window.getSelection()?.isCollapsed) return;
    focusField(segment.dataset.field!);
  }

  const errorText = (field: LocalizedField, error: FieldError) =>
    t(`errors.${error.code}`, {
      label: field.label,
      limit: error.limit ?? 0,
      actual: error.actual ?? 0,
      item: (error.item ?? 0) + 1,
    });

  // --- Preview text: the first and last literal pieces trimmed, as the copied prompt is.
  const segments = result.segments.map((s, i, all) =>
    s.kind === 'text' && i === 0
      ? { ...s, text: s.text.trimStart() }
      : s.kind === 'text' && i === all.length - 1
        ? { ...s, text: s.text.trimEnd() }
        : s,
  );
  const previewText = result.text ?? segments.map((s) => s.text).join('');

  const notice = state.notice;
  const noticeText =
    notice?.kind === 'restored'
      ? t('restored')
      : notice?.kind === 'shared'
        ? t('shared')
        : notice?.kind === 'seriesKept'
          ? t('series.keptNotice', { n: notice.sample })
          : notice?.kind === 'mismatch'
            ? t('mismatch', { version: notice.version, current: version.id })
            : '';

  // --- The example stage (§11.8.4 案例舞台). Each sample has the run recorded for it, if any.
  // While the form holds a sample's values, that sample is on show and its image is their
  // recorded result. Once the values are the reader's own, no image is evidence for them: the
  // stage keeps showing a sample, says so, and choosing another sample changes the stage only.
  const examples = useMemo(() => model.examples ?? [], [model.examples]);
  const runs = useMemo(
    () =>
      sampleRuns(examples, version.samples, spec, {
        id: model.templateId,
        version: version.id,
        language: model.promptLanguage,
      }),
    [examples, version.samples, version.id, spec, model.templateId, model.promptLanguage],
  );
  const held = version.samples.findIndex((_, i) => sameValues(state.values, sampleValues(fields, version.samples, i)));
  const edited = held < 0;
  const shownSample = edited ? (picked ?? state.sample) : held;
  const matched = edited
    ? matchingExample(examples, model.templateId, version.id, state.values, result.text, model.promptLanguage)
    : (runs[held] ?? null);
  const run = matched ?? runs[shownSample] ?? null;
  const runIndex = run ? examples.findIndex((x) => x.id === run.id) : -1;
  const frameNumber = model.frameNumber ?? model.templateId;

  const seriesEdited =
    seriesFields.length > 0 &&
    seriesFields.some((name) => !sameValues({ v: state.values[name] ?? '' }, { v: defaults[name] ?? '' }));

  const selectSample = (index: number) => {
    if (hasSeries && seriesEdited) return loadSample(index, true);
    if (!edited) return loadSample(index);
    setPicked(index);
    setAnnouncement(t('sampleDone', { n: index + 1, total: version.samples.length }));
  };

  const shareUrl =
    // The default sample needs no values in the link: the page itself shows it.
    sameValues(state.values, defaults)
      ? absoluteUrl(model.path)
      : `${absoluteUrl(model.path)}#${encodeShare(version.id, state.values, fields)}`;
  const copyBlocked = {
    label: t('missing', { count: Math.max(missing.length, 1) }),
    active: !result.ok,
    onPress: onBlocked,
  };

  const form = (
    <form className={styles.fields} aria-label={t('fields')} noValidate onSubmit={(event) => event.preventDefault()}>
      {groups.map((group) => (
        <fieldset key={group.id ?? '_'} className={styles.group}>
          <legend
            {...languageAttributes(group.labelLocale)}
            // One group needs no heading of its own: the step already names it.
            className={group.label && groups.length > 1 ? styles.legend : 'visually-hidden'}
          >
            {group.label ?? t('other')}
          </legend>
          {group.fields.map(({ field, index }) => {
            const errors = shown.filter((e) => e.field === field.name);
            const value = state.values[field.name];
            const message = errors.map((e) => errorText(field, e)).join(' ');
            return (
              <div
                key={field.name}
                ref={(el) => {
                  if (el) shells.current.set(field.name, el);
                  else shells.current.delete(field.name);
                }}
                className={styles.field}
                data-var={varColor(index)}
                data-field-shell={field.name}
                data-active={active === field.name || undefined}
                onFocus={() => setActive(field.name)}
                onBlur={(event) => {
                  if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
                  setActive((a) => (a === field.name ? null : a));
                  dispatch({ type: 'touch', field: field.name });
                }}
              >
                <div className={styles.fieldWrap}>
                  {field.scope === 'series' && (
                    <span className={styles.seriesBadge} data-series-field="">
                      {t('series.badge')}
                    </span>
                  )}
                  <FieldControl
                    field={field}
                    value={value}
                    necessity={field.required === (marker === 'required') ? marker : undefined}
                    errorMessage={message}
                    invalidItems={errors.flatMap((e) => (e.item !== undefined ? [e.item] : []))}
                    onChange={(next) => dispatch({ type: 'edit', field: field.name, value: next })}
                  />
                </div>
              </div>
            );
          })}
        </fieldset>
      ))}
    </form>
  );

  return (
    <div className={styles.editor} data-editor={model.templateId} data-version={version.id}>
      <div className={styles.layout}>
        <div className={styles.stageColumn}>
          <TemplateStage
            run={run}
            cover={model.cover}
            matched={!!matched}
            startPrint={frameNumber}
            endPrint={runIndex >= 0 ? `${frameNumber}-${String.fromCharCode(65 + runIndex)}` : undefined}
            samples={runs.map((sampleRun) => ({ run: sampleRun }))}
            active={shownSample}
            onSelect={selectSample}
            onUseValues={edited && version.samples.length > 0 ? () => loadSample(shownSample) : undefined}
          />
        </div>

        <div className={styles.panel}>
          <p className={styles.notice} role="status" data-notice={notice?.kind}>
            {noticeText}
          </p>
          <ol className={styles.steps} aria-label={t('steps.label')}>
            {model.needsInput &&
              (model.inputInstructions ||
                (model.inputSlots && model.inputSlots.length > 0) ||
                model.invariants ||
                model.inspectionChecklist) && (
                <li className={styles.step} data-step="prepare">
                  <h2 className={styles.stepTitle}>{t('steps.prepare')}</h2>
                  {model.inputInstructions && (
                    <p {...languageAttributes(model.inputInstructionsLocale)} className={styles.stepText}>
                      {model.inputInstructions}
                    </p>
                  )}
                  {model.inputSlots && model.inputSlots.length > 0 && (
                    <div className={styles.contractGroup}>
                      <h3 className={styles.contractTitle}>{d('contract.slots')}</h3>
                      <ol className={styles.contractList}>
                        {model.inputSlots.map((slot) => (
                          <li key={slot.id} {...languageAttributes(slot.labelLocale)}>
                            {slot.label}
                          </li>
                        ))}
                      </ol>
                    </div>
                  )}
                  {model.invariants && (
                    <div className={styles.contractGroup}>
                      <h3 className={styles.contractTitle}>{d('contract.invariants')}</h3>
                      <p {...languageAttributes(model.invariantsLocale)} className={styles.stepText}>
                        {model.invariants}
                      </p>
                    </div>
                  )}
                  {model.inspectionChecklist && (
                    <div className={styles.contractGroup}>
                      <h3 className={styles.contractTitle}>{d('contract.checklist')}</h3>
                      <p {...languageAttributes(model.inspectionChecklistLocale)} className={styles.stepText}>
                        {model.inspectionChecklist}
                      </p>
                    </div>
                  )}
                  <p className={styles.hint}>{t('steps.prepareNote')}</p>
                </li>
              )}
            <li className={styles.step} data-step="fill">
              <h2 className={styles.stepTitle}>{t('steps.fill')}</h2>
              {form}
            </li>
            <li className={styles.step} data-step="copy">
              <h2 className={styles.stepTitle}>{t('steps.copy')}</h2>
              {model.inputInstructions && !model.needsInput && (
                <p {...languageAttributes(model.inputInstructionsLocale)} className={styles.stepText}>
                  {model.inputInstructions}
                </p>
              )}
              <div className={styles.preview}>
                <PromptSheet
                  copyText={() => currentPrompt() ?? ''}
                  copyBlocked={copyBlocked}
                  copyShortcut={{ key: 'C', hint: k('withKey', { action: d('copy.label'), key: 'C' }) }}
                  copyButtonId={copyId}
                  onCopied={() => setCopied(true)}
                  fold={false}
                  language={model.promptLanguage}
                  languageName={languageName}
                  showLanguageNote={false}
                  characters={graphemeLength(previewText)}
                  lines={previewText.split('\n').length}
                  textId={previewId}
                >
                  {segments.map((s, i) => {
                    if (s.kind === 'text') return <span key={i}>{s.text}</span>;
                    const field = fields[s.fieldIndex];
                    const pulse = state.pulses[s.name] ?? 0;
                    return (
                      <span
                        key={i}
                        className={styles.variable}
                        data-var={varColor(s.fieldIndex)}
                        data-field={s.name}
                        data-label={s.text ? undefined : (field?.label ?? s.name)}
                        data-empty={s.text ? undefined : ''}
                        data-invalid={s.invalid || undefined}
                        data-active={active === s.name || undefined}
                        data-pulse={pulse ? (pulse % 2 ? 'a' : 'b') : undefined}
                        onClick={onPreviewClick}
                      >
                        <bdi dir="auto" lang="">
                          {s.text}
                        </bdi>
                      </span>
                    );
                  })}
                </PromptSheet>
                {showLanguageNote && <p className={styles.hint}>{d('sheet.languageNote')}</p>}
                {/* What to do with the copied prompt; empty until the first copy. */}
                <p className={styles.next} role="status" data-next="">
                  {copied ? t(model.needsInput ? 'copiedNextWithInput' : 'copiedNext') : ''}
                </p>

                <div className={styles.actions}>
                  {hasSeries && (
                    <Button
                      icon={<Copy aria-hidden="true" />}
                      onPress={() => void copyFullSeries()}
                      data-action="copy-series"
                    >
                      {t('series.copySeries', { count: version.samples.length })}
                    </Button>
                  )}
                  <Button icon={<Download aria-hidden="true" />} onPress={download} data-action="download">
                    {t('download')}
                  </Button>
                  <ShareButton
                    url={shareUrl}
                    title={model.title}
                    labels={{ share: t('share'), copied: t('shareCopied'), failed: t('shareFailed') }}
                    icon={<Link2 aria-hidden="true" />}
                  />
                </div>
              </div>
            </li>
          </ol>

          <div className={styles.foot}>
            <p className={styles.meta}>
              <IsolatedMessage format={(version) => d('template.version', { version })} value={version.id} dir="ltr" />
              {' · '}
              {d('template.fieldCount', { count: fields.length })}
            </p>
            <Button variant="ghost" icon={<RotateCcw aria-hidden="true" />} onPress={reset} data-action="reset">
              {t('reset')}
            </Button>
          </div>
        </div>
      </div>

      {/* Phones: copy stays within reach while the prompt's own button is off screen (§11.8.4 移动端). */}
      <MobileActionBar
        copyText={() => currentPrompt() ?? ''}
        copyBlocked={copyBlocked}
        onCopied={() => setCopied(true)}
        sheetCopyId={copyId}
        shareUrl={shareUrl}
        title={model.title}
        favorite={barFavorite}
      />

      <span role="status" className="visually-hidden">
        {announcement}
      </span>
    </div>
  );
}

type FieldControlProps = {
  field: LocalizedField;
  value: string | string[] | undefined;
  necessity: 'optional' | 'required' | undefined;
  errorMessage: string;
  invalidItems: number[];
  onChange: (value: string | string[]) => void;
};

/** The control for one field (§11.8.4 控件选择); see controlFor. */
function FieldControl({ field, value, necessity, errorMessage, invalidItems, onChange }: FieldControlProps) {
  const kind = controlFor(field);
  const invalid = errorMessage !== '';
  const label = <span {...languageAttributes(field.labelLocale)}>{field.label}</span>;
  const help = field.help ? <span {...languageAttributes(field.helpLocale)}>{field.help}</span> : undefined;
  const options =
    field.type === 'enum'
      ? field.options.map((o) => ({
          ...o,
          label: field.optionLabels[o.value] ?? o.value,
          lang: field.optionLabelLocales?.[o.value] ?? undefined,
        }))
      : [];
  const text = typeof value === 'string' ? value : '';

  if (field.type === 'string-list')
    return (
      <TokenInput
        label={label}
        necessity={necessity}
        description={help}
        value={Array.isArray(value) ? value : []}
        onChange={onChange}
        maxItems={field.maxItems}
        itemMaxLength={field.itemMaxLength}
        separator={field.separator}
        isInvalid={invalid}
        errorMessage={errorMessage}
        invalidItems={invalidItems}
        lang=""
      />
    );

  if (kind === 'ratio' || kind === 'swatch') {
    const Picker = kind === 'ratio' ? AspectRatioPicker : SwatchPicker;
    return (
      <Picker
        label={label}
        necessity={necessity}
        description={help}
        options={options}
        value={text}
        onChange={onChange}
      />
    );
  }
  if (kind === 'segments')
    return (
      <SegmentedControl
        label={label}
        segments={options.map((o) => ({ id: o.value, label: <span {...languageAttributes(o.lang)}>{o.label}</span> }))}
        value={text}
        onChange={(next) => onChange(String(next))}
        description={help}
        wrap
      />
    );
  if (kind === 'select')
    return (
      <Suspense>
        <Select
          label={label}
          description={help}
          options={options.map((o) => ({ id: o.value, label: o.label, lang: o.lang }))}
          selectedKey={text}
          onSelectionChange={(next) => next !== null && onChange(String(next))}
        />
      </Suspense>
    );

  return (
    <TextField
      label={label}
      necessity={necessity}
      description={help}
      multiline={kind === 'textarea'}
      value={text}
      onChange={onChange}
      countLimit={field.type === 'string' ? (field.maxLength ?? undefined) : undefined}
      isRequired={field.required}
      validationBehavior="aria"
      isInvalid={invalid}
      errorMessage={errorMessage}
      inputLang=""
      inputDir="auto"
    />
  );
}
