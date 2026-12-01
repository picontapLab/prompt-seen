import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import { describe, expect, it } from 'vitest';
import { renderTemplate, type FieldSpec, type FieldValues } from './index';
import { editorReducer, initialEditorState } from '@/ui/template-editor/editor-state';

const TEMPLATES_DIR = path.join(process.cwd(), 'content/templates');

function loadCurrentTemplate(id: string) {
  const tDir = path.join(TEMPLATES_DIR, id);
  const entry = YAML.parse(fs.readFileSync(path.join(tDir, 'entry.yaml'), 'utf8'));
  const vDir = path.join(tDir, 'versions', entry.currentVersion);
  const body = fs.readFileSync(path.join(vDir, 'body.txt'), 'utf8');
  const fields: FieldSpec[] = YAML.parse(fs.readFileSync(path.join(vDir, 'fields.yaml'), 'utf8')).fields;
  const sampleDir = path.join(vDir, 'samples');
  const firstSampleFile = fs.readdirSync(sampleDir).sort()[0]!;
  const defaultSample: FieldValues = YAML.parse(fs.readFileSync(path.join(sampleDir, firstSampleFile), 'utf8'));
  const inputsFile = path.join(vDir, 'inputs.yaml');
  const inputs = fs.existsSync(inputsFile) ? YAML.parse(fs.readFileSync(inputsFile, 'utf8')) : null;
  return { id, version: entry.currentVersion as string, body, fields, defaultSample, inputs };
}

describe('template decoupling & clean optional rendering', () => {
  it('renders zero empty quotes and zero dangling labels across all 101 templates when optional fields are cleared', () => {
    const ids = fs
      .readdirSync(TEMPLATES_DIR)
      .filter((d) => /^t_\d+$/.test(d))
      .sort();
    expect(ids.length).toBeGreaterThanOrEqual(101);

    for (const id of ids) {
      const tpl = loadCurrentTemplate(id);
      const values: FieldValues = { ...tpl.defaultSample };
      for (const field of tpl.fields) {
        if (!field.required) {
          values[field.name] = field.type === 'string-list' ? [] : '';
        }
      }
      const rendered = renderTemplate({ body: tpl.body, fields: tpl.fields }, values);
      expect(rendered.ok, `${id}/${tpl.version} failed to render with optional fields cleared`).toBe(true);
      const text = rendered.text!;
      expect(text, `${id}/${tpl.version} has empty quotes`).not.toMatch(/""|“”|「」|«»/);
      expect(text, `${id}/${tpl.version} has dangling label`).not.toMatch(
        /(?:^|\n)[A-Za-z][A-Za-z ]{1,24}:\s*(?:\n|$)/,
      );
    }
  });

  it('decouples all 12 social-post-series templates (t_090..t_101) from original case nouns and slot labels', () => {
    const forbiddenCaseResidue = [
      'pictured mug',
      'repair podcast',
      'sewing objects',
      '街区图',
      '散步笔记',
      '客厅布局',
      '読書会',
      'tarjeta de menú',
      'lunch photo',
      '器物图鉴',
      'clock motif',
      'retrospectiva',
    ];
    const forbiddenSlotLabels = ['Ivory mug', 'Lamp restorer', 'Sewing', 'Lunchbox', 'Blue floral'];

    for (let i = 90; i <= 101; i++) {
      const id = `t_${String(i).padStart(3, '0')}`;
      const tpl = loadCurrentTemplate(id);

      // Ratio must be a structured enum with series scope
      const ratioField = tpl.fields.find((f) => f.name === 'ratio');
      expect(ratioField?.type, `${id} ratio should be enum`).toBe('enum');
      expect(ratioField?.scope, `${id} ratio should have scope: series`).toBe('series');

      // Anchor & visualStyle must have series scope
      expect(tpl.fields.find((f) => f.name === 'anchor')?.scope).toBe('series');
      expect(tpl.fields.find((f) => f.name === 'visualStyle')?.scope).toBe('series');

      // Substitute completely unrelated cross-category product
      const rendered = renderTemplate(
        { body: tpl.body, fields: tpl.fields },
        {
          anchor: 'Keep the brushed titanium coffee grinder body and knurled dial identical.',
          visualStyle: 'matte slate stone backdrop, crisp studio rim light, warm white typography',
          ratio: '4:5',
          scene: 'Center the grinder at lower third with clean negative space above.',
          headline: 'APEX GRIND 01',
          detail: 'Precision steel burrs',
        },
      );
      expect(rendered.ok, `${id} failed cross-category render`).toBe(true);
      const lower = rendered.text!.toLowerCase();
      for (const banned of forbiddenCaseResidue) {
        expect(lower, `${id} leaked original case noun "${banned}"`).not.toContain(banned.toLowerCase());
      }

      // Generic input slot labels
      const slots: { labels?: { en?: string } }[] = tpl.inputs?.slots ?? [];
      const slotEnLabels = slots.map((s) => String(s.labels?.en ?? '')).join(' ');
      for (const bannedSlot of forbiddenSlotLabels) {
        expect(slotEnLabels, `${id} slot leaked "${bannedSlot}"`).not.toContain(bannedSlot);
      }
    }
  });

  it('preserves scope: series fields when switching samples in editorReducer', () => {
    const start = initialEditorState({
      anchor: 'Original mug anchor',
      visualStyle: 'Clay paper',
      ratio: '4:5',
      scene: 'Page 1 scene',
      headline: 'Page 1 headline',
    });
    const edited = editorReducer(
      editorReducer(start, { type: 'edit', field: 'anchor', value: 'My custom titanium grinder anchor' }),
      { type: 'edit', field: 'visualStyle', value: 'Dark slate stone' },
    );
    const switched = editorReducer(edited, {
      type: 'loadSample',
      sample: 1,
      values: {
        anchor: 'Original mug anchor',
        visualStyle: 'Clay paper',
        ratio: '4:5',
        scene: 'Page 2 close-up scene',
        headline: 'Page 2 headline',
      },
      preserveFields: ['anchor', 'visualStyle', 'ratio'],
      notice: { kind: 'seriesKept', sample: 2 },
    });
    expect(switched.values.anchor).toBe('My custom titanium grinder anchor');
    expect(switched.values.visualStyle).toBe('Dark slate stone');
    expect(switched.values.scene).toBe('Page 2 close-up scene');
    expect(switched.values.headline).toBe('Page 2 headline');
    expect(switched.sample).toBe(1);
    expect(switched.notice).toEqual({ kind: 'seriesKept', sample: 2 });
  });
});
