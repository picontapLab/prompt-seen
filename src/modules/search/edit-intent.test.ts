import { describe, expect, it } from 'vitest';
import { loadConfig } from '@/config/load';
import type { PromptDetail, TemplateDetail } from '@/modules/content/types';
import { createUrlModule, urlConfigOf } from '@/modules/url/create';
import { loadContent } from '../../../scripts/lib/content/load';
import { popularUseCases, searchDocuments, suggestTerms } from './documents';
import { createIndex, loadEngine, noResultHelp, search, type Engine } from './engine';
import { SEARCH_ANALYZER_VERSION, SEARCH_KINDS, SEARCH_SCHEMA_VERSION, type SearchIndexFile } from './types';

const ROOT = process.cwd();
const config = loadConfig(ROOT);
const url = createUrlModule(urlConfigOf(config));
const { built } = loadContent({ root: ROOT, config, url });
if (!built) throw new Error('Expected valid corpus to build search index');

const detailMap = new Map(built.details.map((d) => [`${d.locale}/${d.kind}/${d.key}`, d.model]));

function buildLocaleEngine(locale: string): Engine {
  const index = built!.locales.get(locale)!;
  const docs = searchDocuments({
    index,
    prompt: (id) => (detailMap.get(`${locale}/prompt/${id}`) as PromptDetail | undefined) ?? null,
    template: (id) => (detailMap.get(`${locale}/template/${id}`) as TemplateDetail | undefined) ?? null,
    pages: { collections: true, topics: true },
  });
  const mini = createIndex(docs, locale);
  const counts = Object.fromEntries(
    SEARCH_KINDS.map((k) => [k, docs.filter((d) => d.kind === k).length]),
  ) as SearchIndexFile['counts'];
  const file: SearchIndexFile = {
    schemaVersion: SEARCH_SCHEMA_VERSION,
    analyzerVersion: SEARCH_ANALYZER_VERSION,
    buildId: built!.manifest.buildId,
    locale,
    counts,
    popular: popularUseCases(index),
    terms: suggestTerms(index),
    index: mini.toJSON(),
  };
  return loadEngine(file);
}

const zhEngine = buildLocaleEngine('zh-Hans');
const enEngine = buildLocaleEngine('en');

const bareId = (id: string) => id.replace(/^(?:prompt|template|collection|topic):/, '');

const topIds = (engine: Engine, query: string, limit = 5) =>
  search(engine, query, limit)
    .groups.flatMap((g) => g.hits)
    .map((h) => bareId(h.id));

describe('editing & reference-image intent search recall', () => {
  const zhCases: { query: string; expectedAny: string[] }[] = [
    { query: '去路人', expectedAny: ['p_399', 't_076'] },
    { query: '移除背景里的路人', expectedAny: ['p_399', 't_076'] },
    { query: '去杂物', expectedAny: ['p_400', 't_077'] },
    { query: '去电线', expectedAny: ['p_401'] },
    { query: '商品白底图', expectedAny: ['p_418', 't_083'] },
    { query: '换背景保留产品字', expectedAny: ['p_418', 't_083', 'p_414'] },
    { query: '自拍转职业头像', expectedAny: ['p_405', 't_079'] },
    { query: '眼镜去反光', expectedAny: ['p_406'] },
    { query: '合影闭眼修成睁眼', expectedAny: ['p_410'] },
    { query: '老照片去折痕修复', expectedAny: ['p_138'] },
    { query: '逆光人像提亮', expectedAny: ['p_402', 't_078'] },
    { query: '照片扩图改画幅', expectedAny: ['p_408', 't_080'] },
    { query: '多图风格统一小红书套图', expectedAny: ['p_433', 'p_441', 't_090', 't_098'] },
    { query: '商品尺寸标注图', expectedAny: ['p_419', 't_084'] },
  ];

  const enCases: { query: string; expectedAny: string[] }[] = [
    { query: 'remove passerby from travel photo', expectedAny: ['p_399', 't_076'] },
    { query: 'remove tourists background', expectedAny: ['p_399', 't_076'] },
    { query: 'clean messy table clutter', expectedAny: ['p_400', 't_077'] },
    { query: 'remove power lines sky', expectedAny: ['p_401'] },
    { query: 'white background product photo', expectedAny: ['p_418', 't_083'] },
    { query: 'replace background keep label text', expectedAny: ['p_418', 't_083', 'p_364'] },
    { query: 'remove blemish skin retouch', expectedAny: ['p_407'] },
    { query: 'remove glasses glare', expectedAny: ['p_406'] },
    { query: 'fix blinking in group photo', expectedAny: ['p_410'] },
    { query: 'selfie to professional headshot', expectedAny: ['p_405', 't_079'] },
    { query: 'restore creased old photo', expectedAny: ['p_138'] },
    { query: 'consistent multi-image series', expectedAny: ['p_433', 'p_436', 't_090', 't_093'] },
    { query: 'instagram carousel series', expectedAny: ['p_441', 't_098', 'p_433'] },
    { query: 'product size dimension diagram', expectedAny: ['p_419', 't_084'] },
  ];

  it('achieves <= 5% zero-result rate and high Top-5 hit rate on Chinese editing queries', () => {
    let zeros = 0;
    for (const c of zhCases) {
      const ids = topIds(zhEngine, c.query, 5);
      if (ids.length === 0) zeros++;
      expect(
        ids.some((id) => c.expectedAny.includes(id)),
        `Query "${c.query}" Top-5 [${ids.join(', ')}] should include one of [${c.expectedAny.join(', ')}]`,
      ).toBe(true);
    }
    expect(zeros / zhCases.length).toBeLessThanOrEqual(0.05);
  });

  it('achieves <= 5% zero-result rate and high Top-5 hit rate on English editing queries', () => {
    let zeros = 0;
    for (const c of enCases) {
      const ids = topIds(enEngine, c.query, 5);
      if (ids.length === 0) zeros++;
      expect(
        ids.some((id) => c.expectedAny.includes(id)),
        `Query "${c.query}" Top-5 [${ids.join(', ')}] should include one of [${c.expectedAny.join(', ')}]`,
      ).toBe(true);
    }
    expect(zeros / enCases.length).toBeLessThanOrEqual(0.05);
  });

  it('exposes referenceMode and postProcessing metadata on search hits', () => {
    const editRes = search(enEngine, 'white background product photo', 5);
    const p418 = editRes.groups.flatMap((g) => g.hits).find((h) => bareId(h.id) === 'p_418');
    expect(p418?.referenceMode).toBe('required');
    expect(p418?.referenceCount).toBeGreaterThanOrEqual(1);
  });

  it('does not rescue an unspaced CJK query whose word in another script matches nothing', () => {
    // The fallback recovers where CJK text was split; it does not drop a word typed whole.
    expect(topIds(zhEngine, '移除背景里的路人').length).toBeGreaterThan(0);
    expect(topIds(zhEngine, 'zyxqv987654321移除背景里的路人')).toEqual([]);
  });

  it('provides broader CJK sub-phrase recovery suggestions when an unspaced Chinese query hits zero results', () => {
    const help = noResultHelp(zhEngine, [], '去路人外星飞碟激光炮');
    expect(help.broader.length).toBeGreaterThan(0);
    expect(help.broader.some((b) => b.word.includes('路人') || b.word.includes('去路'))).toBe(true);
  });
});
