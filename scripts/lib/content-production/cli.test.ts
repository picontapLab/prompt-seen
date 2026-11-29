import { writeRequiredPages } from '../../../tests/support/localization-pages';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import sharp from 'sharp';
import YAML from 'yaml';
import { afterEach, expect, it } from 'vitest';
import { importMedia } from '../media/import';
import { localStorage } from '../media/storage';
import { recipeReviewHash } from './publish';

const roots: string[] = [];
afterEach(() => roots.splice(0).forEach((root) => fs.rmSync(root, { recursive: true, force: true })));

it.each([0, 1, 2])(
  'publishes a %i-reference case through the actual CLI and rejects stale input',
  async (count) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'produce-cli-'));
    roots.push(root);
    fs.mkdirSync(path.join(root, 'content'), { recursive: true });
    for (const file of ['locales.yaml', 'site.yaml'])
      fs.copyFileSync(`content/${file}`, path.join(root, 'content', file));
    fs.mkdirSync(path.join(root, 'content/taxonomy'));
    for (const name of fs.readdirSync('content/taxonomy').filter((name) => name.endsWith('.yaml')))
      fs.copyFileSync(path.join('content/taxonomy', name), path.join(root, 'content/taxonomy', name));
    const registryFile = path.join(root, 'content/locales.yaml');
    const registry = YAML.parse(fs.readFileSync(registryFile, 'utf8'));
    for (const locale of registry.locales) locale.enabled = ['en', 'zh-Hans'].includes(locale.code);
    fs.writeFileSync(registryFile, YAML.stringify(registry));
    writeRequiredPages(root, ['en', 'zh-Hans']);
    const site = YAML.parse(fs.readFileSync(path.join(root, 'content/site.yaml'), 'utf8'));
    site.home = { featured: [] };
    site.feed = { showcase: [], interludes: [] };
    fs.writeFileSync(path.join(root, 'content/site.yaml'), YAML.stringify(site));
    const output = path.join(root, 'output.png');
    await sharp({ create: { width: 320, height: 320, channels: 3, background: '#567890' } })
      .png()
      .toFile(output);
    // Distinct pixels: importMedia returns the existing record for bytes it already holds.
    const references = await Promise.all(
      Array.from({ length: count }, async (_, index) => {
        const file = path.join(root, `reference-${index}.png`);
        await sharp({ create: { width: 320, height: 320, channels: 3, background: `#90785${index}` } })
          .png()
          .toFile(file);
        return { slotId: `subject${index}`, path: file };
      }),
    );
    const declaredCredit = {
      creator: 'Reference photographer',
      creditText: 'Licensed reference photo',
      copyrightNotice: null,
      sourceUrl: 'https://example.org/reference',
      license: 'CC BY 4.0',
      licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
      acquireLicenseUrl: null,
    };
    if (references[0])
      await importMedia({
        dir: path.join(root, 'content'),
        storage: localStorage(path.join(root, 'public')),
        input: fs.readFileSync(references[0].path),
        slug: 'licensed-reference',
        metadata: { alt: { en: 'Reference photo', 'zh-Hans': '参考照片' }, credit: declaredCredit },
      });
    const call = (command: string, input?: unknown, extra: string[] = []) => {
      const file = path.join(root, 'input.json');
      if (input) fs.writeFileSync(file, JSON.stringify(input));
      return JSON.parse(
        execFileSync(
          process.execPath,
          [
            '--import',
            'tsx',
            path.resolve('scripts/content-produce.ts'),
            command,
            '--root',
            root,
            '--key',
            'fixture',
            ...(input ? ['--file', file] : []),
            ...extra,
          ],
          { encoding: 'utf8' },
        ),
      );
    };
    const definition = {
      key: 'fixture',
      candidateId: 'cli-fixture',
      prompt: 'A blue ceramic sculpture.',
      references,
      targetAspectRatio: '1:1',
    };
    call('plan', definition);
    call('claim');
    call('record', { outputPath: output, provider: 'Fixture', model: null });
    const rejection =
      count === 1
        ? call('review', { accepted: false, notes: 'Background outside original tolerance', reviewer: 'test' }).review
        : undefined;
    const accepted = call(rejection ? 'reconsider' : 'review', {
      accepted: true,
      notes: 'Integration fixture',
      reviewer: 'test',
    }).review;
    const copy = {
      title: 'Ceramic sculpture',
      description: 'A test sculpture.',
      body: '## Use\n\nA fixture for the CLI.',
    };
    const recipe = {
      candidateId: definition.candidateId,
      slug: 'ceramic-sculpture',
      categoryId: 'product',
      useCaseIds: count ? ['photo-cleanup'] : [],
      body: definition.prompt,
      fields: [],
      values: {},
      inputRequirements: {
        referenceImage: count ? 'required' : 'none',
        instructions: count
          ? { en: 'Upload the reference images in slot order.', 'zh-Hans': '按槽位顺序上传参考图片。' }
          : {},
        slots: references.map((reference) => ({
          id: reference.slotId,
          labels: { en: reference.slotId, 'zh-Hans': `参考图片 ${reference.slotId}` },
          min: 1,
          max: 1,
        })),
      },
      locales: {
        en: copy,
        'zh-Hans': { title: '陶瓷雕塑', description: '测试用雕塑。', body: '## 使用\n\n生产工具测试夹具。' },
      },
      alt: { en: 'Ceramic sculpture', 'zh-Hans': '陶瓷雕塑' },
    };
    const plan = call('prepare', {
      ...recipe,
      editorialReview: {
        reviewer: 'test',
        reviewedAt: new Date().toISOString(),
        contentHash: recipeReviewHash(recipe),
      },
    });
    const first = call('apply', undefined, ['--hash', plan.planHash]);
    expect(call('apply', undefined, ['--hash', plan.planHash])).toEqual(first);
    const status = call('status')[0];
    const receipt = JSON.parse(fs.readFileSync(path.join(root, 'production/applied/fixture.json'), 'utf8'));
    expect(status.publication).toBe('applied');
    for (const record of [status, receipt]) {
      expect(record.review).toEqual(accepted);
      expect(record.previousReviews).toEqual(rejection ? [rejection] : undefined);
    }
    expect(fs.readdirSync(path.join(root, 'content/prompts'))).toHaveLength(1);
    const run = YAML.parse(fs.readFileSync(path.join(root, 'content/examples', first.example, 'run.yaml'), 'utf8'));
    expect(run.referenceAssetIds).toHaveLength(count);
    // Preserve declared credits and IPTC (§9.7); never infer a new input's author from its path.
    for (const [index, id] of run.referenceAssetIds.entries()) {
      const media = YAML.parse(fs.readFileSync(path.join(root, 'content/media', `${id}.yaml`), 'utf8'));
      expect(media.credit).toMatchObject(
        index === 0 ? declaredCredit : { creator: null, creditText: null, license: null },
      );
      for (const variant of [media.variants.detail, media.variants.og]) {
        const bytes = fs.readFileSync(path.join(root, 'public', variant.key)).toString('latin1');
        if (index === 0) expect(bytes).toContain(declaredCredit.creator);
        else expect(bytes).not.toContain('dc:creator');
      }
    }
    if (count) {
      fs.appendFileSync(references[0]!.path, 'changed');
      expect(() => call('plan', definition)).toThrow();
    }
  },
  60_000,
);
