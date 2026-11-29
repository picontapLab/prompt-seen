import { koreanAliases } from './korean';
import { traditionalChineseAliases } from './traditional-chinese';
import { normalizeTerm, queryTerms, tokenize } from './tokenize';
import type { SearchKind } from './types';

// Maintained domain vocabulary, deliberately not an arbitrary compound-word splitter.
const GERMAN_PRODUCT_PHOTOGRAPHY = [
  'Produktfotografie',
  'Produktfoto',
  'Produktbilder',
  'Produktaufnahme',
  'Packshot',
  'product photography',
] as const;

const GERMAN_TERMS = [
  ['Porträt', 'Portrait', 'portrait'],
  ['Poster', 'Plakat', 'poster'],
  ['Sticker', 'Aufkleber', 'sticker'],
  ['Bildkomposition', 'Komposition', 'Bildaufbau', 'composition'],
  ['Hintergrund', 'background'],
  ['Beleuchtung', 'Licht', 'Lichtgestaltung', 'Konturlicht', 'lighting', 'light'],
  ['Vorlage', 'Vorlagen', 'template'],
  ['Alltag', 'Alltagsmotiv', 'natürlichen Gebrauch', 'everyday', 'lifestyle'],
  ['Tee', 'Teedose', 'tea'],
  ['Salbei', 'Salbeigrün', 'salbeigrünem', 'sage'],
] as const;

// Explicit domain compounds keep recall predictable without guessing arbitrary word splits.
const GERMAN_COMPOUNDS = [
  ['Alltagsstraße', 'Straße Alltag'],
  ['Nachbarschaftsstraße', 'Straße Nachbarschaft'],
  ['Konzertposter', 'Konzert Poster'],
  ['Produktposter', 'Produkt Poster'],
  ['Bürokatze', 'Büro Katze'],
  ['Reaktionssticker', 'Reaktion Sticker'],
] as const;

const GERMAN_KINDS: Record<SearchKind, string> = {
  prompt: 'Prompt',
  template: 'Vorlage',
  collection: 'Sammlung',
  topic: 'Thema',
};

const SPANISH_TERMS = [
  ['póster', 'pósteres', 'cartel', 'carteles', 'poster', 'posters'],
  ['pegatina', 'pegatinas', 'sticker', 'stickers'],
  ['plantilla', 'plantillas', 'template', 'templates'],
  ['retrato', 'retratos', 'portrait', 'portraits'],
  // A city plan is a map; bare «plano» also means a camera shot and is not an alias.
  ['mapa', 'plano urbano'],
] as const;

const SPANISH_PRODUCT_PHOTOGRAPHY = [
  'fotografía de producto',
  'fotografía de productos',
  'foto de producto',
  'fotos de producto',
  'packshot',
  'product photography',
] as const;

const SPANISH_KINDS: Record<SearchKind, string> = {
  prompt: 'prompt',
  template: 'plantilla',
  collection: 'colección',
  topic: 'tema',
};

const PORTUGUESE_TERMS = [
  ['retrato', 'retratos', 'portrait', 'portraits'],
  ['cartaz', 'cartazes', 'pôster', 'pôsteres', 'poster', 'posters'],
  ['adesivo', 'adesivos', 'sticker', 'stickers'],
  ['template', 'templates', 'modelo de prompt', 'modelos de prompt'],
  ['coleção', 'coleções', 'collection', 'collections'],
  ['composição', 'composições', 'composition'],
  ['fundo', 'fundos', 'background'],
  ['iluminação', 'lighting'],
  ['imagem de referência', 'imagens de referência', 'reference image'],
] as const;

const PORTUGUESE_PRODUCT_PHOTOGRAPHY = [
  'fotografia de produto',
  'fotografia de produtos',
  'foto de produto',
  'fotos de produto',
  'packshot',
  'product photography',
] as const;

const PORTUGUESE_KINDS: Record<SearchKind, string> = {
  prompt: 'prompt',
  template: 'template',
  collection: 'coleção',
  topic: 'tema',
};

const FRENCH_TERMS = [
  ['affiche', 'poster'],
  ['autocollant', 'sticker'],
  ['éclairage', 'lighting'],
  ['portrait', 'portraits'],
  ['modèle de prompt', 'gabarit', 'template'],
] as const;

const FRENCH_PRODUCT_PHOTOGRAPHY = [
  'photographie de produit',
  'photographie de produits',
  'photo de produit',
  'photo de produits',
  'photos de produits',
  'packshot',
  'product photography',
] as const;

const FRENCH_KINDS: Record<SearchKind, string> = {
  prompt: 'prompt',
  template: 'modèle de prompt gabarit template',
  collection: 'collection',
  topic: 'thème',
};

const ITALIAN_TERMS = [
  ['ritratto', 'ritratti', 'portrait', 'portraits'],
  ['adesivo', 'adesivi', 'sticker', 'stickers'],
  ['modello di prompt', 'modelli di prompt', 'template', 'templates'],
  ['raccolta', 'raccolte', 'collection', 'collections'],
  ['tema', 'temi', 'topic', 'topics'],
  ['illuminazione', 'lighting'],
  ['sfondo', 'sfondi', 'background'],
] as const;

const ITALIAN_PRODUCT_PHOTOGRAPHY = [
  'fotografia di prodotto',
  'fotografia di prodotti',
  'foto di prodotto',
  'foto di prodotti',
  'product photography',
  'packshot',
] as const;

const ITALIAN_KINDS: Record<SearchKind, string> = {
  prompt: 'prompt',
  template: 'modello di prompt modelli di prompt template templates',
  collection: 'raccolta raccolte collection collections',
  topic: 'tema temi topic topics',
};

// Explicit inflections, not suffix stripping: arbitrary Russian words and model IDs stay intact.
const RUSSIAN_TERMS = [
  ['портрет', 'портрета', 'портреты', 'портретов', 'портретом', 'портрете', 'portrait', 'portraits'],
  ['неоновый', 'неоновая', 'неоновое', 'неоновой', 'неонового', 'неоновым', 'неоновые', 'neon'],
  ['шаблон', 'шаблона', 'шаблоны', 'шаблонов', 'template', 'templates'],
  ['постер', 'постера', 'постеры', 'постеров', 'плакат', 'плакаты', 'плаката', 'poster', 'posters'],
  ['стикер', 'стикеры', 'наклейка', 'наклейки', 'sticker', 'stickers'],
  ['освещение', 'освещения', 'lighting'],
  ['студия', 'студии', 'студийный', 'студийная', 'студийное', 'студийной', 'studio'],
  ['подборка', 'подборки', 'подборок', 'collection', 'collections'],
  ['тема', 'темы', 'topic', 'topics'],
  ['тушь', 'тушью', 'туши', 'ink'],
  ['свадьба', 'свадьбы', 'свадебная', 'свадебный', 'свадебное', 'свадебной', 'wedding'],
  ['два', 'две', 'двух'],
] as const;

const RUSSIAN_PRODUCT_PHOTOGRAPHY = [
  'предметная съёмка',
  'предметной съёмки',
  'предметную съёмку',
  'съёмка товаров',
  'packshot',
  'product photography',
] as const;

const RUSSIAN_KINDS: Record<SearchKind, string> = {
  prompt: 'промпт промпты',
  template: 'шаблон',
  collection: 'подборка',
  topic: 'тема',
};

// Each language uses the same low-weight expansion contract; only vocabulary differs.
const PROFILES = {
  fr: {
    terms: FRENCH_TERMS,
    compounds: [],
    kinds: FRENCH_KINDS,
    productPhotography: FRENCH_PRODUCT_PHOTOGRAPHY,
    photography: 'photographie',
  },
  it: {
    terms: ITALIAN_TERMS,
    compounds: [],
    kinds: ITALIAN_KINDS,
    productPhotography: ITALIAN_PRODUCT_PHOTOGRAPHY,
    photography: 'fotografia',
  },
  ru: {
    terms: RUSSIAN_TERMS,
    compounds: [],
    kinds: RUSSIAN_KINDS,
    productPhotography: RUSSIAN_PRODUCT_PHOTOGRAPHY,
    photography: 'фотография',
  },
  ar: {
    terms: [
      ['قالب', 'قوالب', 'القالب', 'القوالب', 'template', 'templates'],
      ['أمر نصي', 'أوامر نصية', 'الأوامر النصية', 'prompt', 'prompts'],
      ['مجموعة', 'مجموعات', 'المجموعة', 'المجموعات', 'collection', 'collections'],
      ['موضوع', 'موضوعات', 'الموضوع', 'الموضوعات', 'topic', 'topics'],
      ['بورتريه', 'صورة شخصية', 'صور شخصية', 'portrait', 'portraits'],
      ['ملصق إعلاني', 'ملصقات إعلانية', 'الملصق الإعلاني', 'poster', 'posters'],
      ['ملصق لاصق', 'ملصقات لاصقة', 'الملصق اللاصق', 'sticker', 'stickers'],
      ['إضاءة', 'الإضاءة', 'بالإضاءة', 'بإضاءة', 'lighting'],
      ['خلفية', 'خلفيات', 'الخلفية', 'الخلفيات', 'background'],
      ['صورة مرجعية', 'صور مرجعية', 'الصورة المرجعية', 'reference image'],
      ['حملة منتجات', 'حملة منتج', 'لحملة منتج', 'حملة المنتجات', 'حملة المنتج', 'product campaign'],
      ['استوديو', 'الاستوديو', 'studio'],
      ['غلاف', 'الغلاف', 'لغلاف', 'أغلفة'],
      ['حملة', 'الحملة', 'لحملة'],
      ['فرصة', 'الفرصة', 'لفرصة', 'فرص'],
      ['سوق', 'السوق', 'سوقية', 'السوقية'],
      ['3x3', '3×3'],
    ],
    compounds: [],
    kinds: {
      prompt: 'أمر نصي',
      template: 'قالب قوالب القالب القوالب template templates',
      collection: 'مجموعة مجموعات المجموعة المجموعات collection collections',
      topic: 'موضوع موضوعات الموضوع الموضوعات topic topics',
    },
    productPhotography: ['تصوير المنتجات', 'تصوير منتجات', 'تصوير المنتج', 'product photography', 'packshot'],
    photography: 'تصوير',
  },
  pt: {
    terms: PORTUGUESE_TERMS,
    compounds: [],
    kinds: PORTUGUESE_KINDS,
    productPhotography: PORTUGUESE_PRODUCT_PHOTOGRAPHY,
    photography: 'fotografia',
  },
  de: {
    terms: GERMAN_TERMS,
    compounds: GERMAN_COMPOUNDS,
    kinds: GERMAN_KINDS,
    productPhotography: GERMAN_PRODUCT_PHOTOGRAPHY,
    photography: 'Fotografie',
  },
  es: {
    terms: SPANISH_TERMS,
    compounds: [],
    kinds: SPANISH_KINDS,
    productPhotography: SPANISH_PRODUCT_PHOTOGRAPHY,
    photography: 'fotografía',
  },
} as const;

const ZH_HANS_TERMS = [
  ['去路人', '消除路人', '移除路人', '去掉路人', '背景路人', '游客'],
  ['去杂物', '清理杂物', '移除杂物', '消除杂物', '桌面杂物', '清理桌面'],
  ['去电线', '移除电线', '消除电线', '架空电线', '架空线'],
  ['瑕疵', '修瑕疵', '去瑕疵', '祛痘', '痘印', '斑点'],
  ['反光', '去反光', '减弱反光', '眼镜反光', '镜片反光', '眩光', '倒影'],
  ['逆光', '提亮', '补光', '补脸', '逆光人像', '逆光合影'],
  ['扩图', '改画幅', '扩展画布', '延展画面', '补画'],
  ['白底图', '白底商品图', '商品白底图', '纯白背景', '抠图换白底', '抠图'],
  ['换背景', '整理背景', '替换背景', '背景替换', '保留产品字', '保留刻字', '保留标记'],
  ['闭眼', '睁眼', '修成睁眼', '合影闭眼'],
  ['老照片', '旧照', '折痕', '照片修复', '老照片修复', '去折痕'],
  ['职业头像', '自拍转头像', '自拍转职业头像', '证件照', '形象照'],
  ['多图套版', '多图风格统一', '风格统一', '图文套图', '小红书套图', '小红书', '系列图', '套图', '轮播'],
  ['表情包', '贴纸', '真人照片转表情包', '宠物变人', '宠物拟人'],
  ['极简', '极简主义', '简约'],
  ['封面', '书籍封面', '书封'],
] as const;

const EN_TERMS = [
  ['passerby', 'tourists', 'tourist', 'photobomber', 'background people', 'crowd'],
  ['clutter', 'messy', 'tidy', 'cleanup', 'clean up', 'desk', 'table'],
  ['overhead wires', 'power lines', 'wires', 'cables'],
  ['glare', 'reflection', 'lens glare'],
  ['eyeglasses', 'glasses', 'spectacles'],
  ['blemish', 'acne', 'skin retouch', 'retouch', 'retouching', 'spot'],
  ['closed eyes', 'blinking', 'blink', 'open eyes'],
  ['outpaint', 'uncrop', 'extend', 'expand', 'aspect ratio'],
  ['white background', 'pure white background', 'cutout', 'packshot', 'product listing'],
  ['replace background', 'swap background', 'change background', 'clean up the background'],
  ['keep label', 'preserve text', 'keep text', 'existing markings', 'label text'],
  ['carousel', 'series', 'multi-image', 'consistent series', 'multi-image series'],
  ['minimal', 'minimalist'],
  ['dimension', 'dimensions', 'measurement', 'measurements'],
  ['blueprint', 'cutaway', 'technical drawing'],
  ['battle', 'pixel art', 'sprite'],
  ['pet as human', 'pet into human', 'turn pet into human'],
] as const;

function zhHansAliases(text: string): string {
  const norm = normalizeTerm(text, 'zh-Hans');
  const out: string[] = [];
  for (const group of ZH_HANS_TERMS) {
    if (group.some((phrase) => norm.includes(normalizeTerm(phrase, 'zh-Hans')))) {
      out.push(...group);
    }
  }
  return [...new Set(out)].join(' ');
}

function enAliases(text: string): string {
  const norm = normalizeTerm(text, 'en');
  const tokens = new Set(tokenize(text, 'en'));
  const contains = (phrase: string) => {
    const words = queryTerms(phrase, 'en');
    if (words.length <= 1) return words.length === 1 && tokens.has(words[0]!);
    const escaped = normalizeTerm(phrase, 'en')
      .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      .replace(/\s+/g, '\\s+');
    return new RegExp(`(?:^|[^a-z0-9])${escaped}(?=$|[^a-z0-9])`).test(norm);
  };
  const out: string[] = [];
  for (const group of EN_TERMS) {
    if (group.some(contains)) out.push(...group);
  }
  return [...new Set(out)].join(' ');
}

export function domainAliases(text: string, locale: string, kind?: SearchKind): string {
  if (locale === 'zh-Hant') return traditionalChineseAliases(text, kind);
  if (locale === 'zh-Hans') return zhHansAliases(text);
  const language = locale.split('-')[0]!.toLowerCase();
  if (language === 'en') return enAliases(text);
  if (language === 'ko')
    return (
      koreanAliases(text) +
      (kind ? ` ${{ prompt: '프롬프트', template: '템플릿', collection: '컬렉션', topic: '주제' }[kind]}` : '')
    );
  if (
    language !== 'de' &&
    language !== 'es' &&
    language !== 'pt' &&
    language !== 'fr' &&
    language !== 'it' &&
    language !== 'ru' &&
    language !== 'ar'
  )
    return '';
  const profile = PROFILES[language];
  const terms = new Set(queryTerms(text, locale));
  const compounds = profile.compounds
    .filter(([word]) => terms.has(queryTerms(word, locale)[0]!))
    .map(([, words]) => words);
  const extra = [...compounds, ...(kind ? [profile.kinds[kind]] : [])];
  for (const word of queryTerms(extra.join(' '), locale)) terms.add(word);
  const phraseText = ` ${tokenize(text, locale).join(' ')} `;
  const contains = (word: string) => {
    // Separate mentions of «primer plano» and «fondo urbano» do not describe a city map.
    if (language === 'es' && word === 'plano urbano')
      return /(?:^|[^\p{L}\p{N}])plano[ \t]+urbano(?=$|[^\p{L}\p{N}])/u.test(normalizeTerm(text, locale));
    // Preserve repeated words in contiguous French phrases, without synthetic kind tokens.
    const words = language === 'fr' ? tokenize(word, locale) : queryTerms(word, locale);
    // Match a phrase in actual prose, without crossing punctuation or synthetic kind text.
    if (language === 'it' && words.length > 1)
      return new RegExp(`(?:^|[^\\p{L}\\p{N}])${words.join('\\s+')}(?=$|[^\\p{L}\\p{N}])`, 'u').test(
        normalizeTerm(text, locale),
      );
    if ((language === 'ar' || language === 'ru' || language === 'fr') && words.length > 1) {
      const phrase = normalizeTerm(word, locale)
        .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        .replace(/[ \t]+/g, '[ \\t]+');
      return new RegExp(`(?:^|[^\\p{L}\\p{N}])${phrase}(?=$|[^\\p{L}\\p{N}])`, 'u').test(normalizeTerm(text, locale));
    }
    // A Portuguese phrase must occur in the prose. The synthetic kind "prompt"
    // must not turn "modelo de IA" into "modelo de prompt" (a template).
    return language === 'pt' && words.length > 1
      ? phraseText.includes(` ${words.join(' ')} `)
      : words.every((term) => terms.has(term));
  };
  const synonyms = profile.terms.filter((group) => group.some(contains)).flat();
  // Product photography is photography; the reverse would turn family portraits into packshots.
  const photography = profile.productPhotography.some(contains)
    ? [...profile.productPhotography, profile.photography]
    : [];
  // Bare manifesto may mean a declaration; only known posters get these aliases.
  const posters = language === 'it' && contains('poster') ? ['manifesto', 'manifesti'] : [];
  return [...extra, ...synonyms, ...photography, ...posters].join(' ');
}
