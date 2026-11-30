import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** A site.json to serve. `data` is deliberately loose: the hostile set holds values of the wrong type. */
export interface Dataset { name: 'public' | 'stress' | 'hostile-40' | 'odd-ids' | 'one'; data: any }

const readJson = (path: string): unknown =>
  JSON.parse(readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8'));

/*
 * What a payload does if it is ever run. The suite looks for each of these traces:
 * a changed title, a global flag, and a request for the probe image.
 */
const JS = "document.title='XSS';window.__xss=1";
export const XSS_PROBE_PATH = '/xss-probe.png';
/** A field no page may show: the brief says fields outside its table are ignored. */
export const IGNORED_MARKER = 'zz-ignored-field';

type Payload = (field: string) => string;
const html: Payload = (f) => `<b>Bold ${f}</b> <i>italic</i> &amp; &lt;entity&gt; <style>body{display:none}</style><h1>${f}</h1>`;
const script: Payload = (f) => `<script>${JS}</script> Script ${f}`;
const imgOnError: Payload = (f) => `<img src="${XSS_PROBE_PATH}?f=${f}" onerror="${JS}"> Image ${f}`;
const breakout: Payload = (f) =>
  `"><svg onload="${JS}"><iframe src="javascript:${JS}"></iframe> '--></title></textarea><script>${JS}</script> Breakout ${f}`;

const UNSAFE_URLS = [
  `javascript:${JS}`,
  `data:text/html,<script>${JS}</script>`,
  'vbscript:msgbox("XSS")',
  ` JaVaScRiPt:${JS}`,
  `JAVASCRIPT:${JS}`,
  `java\tscript:${JS}`,
  `\u0001javascript:${JS}`,
  'file:///etc/passwd',
  'blob:https://example.com/0b1c2d3e',
  '//example.com/protocol-relative',
  '/absolute/path',
  '#/projects/zephyr-core',
];

/** A small seeded generator, so the set is the same on every run. */
function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const WORDS = ['amber', 'basalt', 'cobalt', 'drift', 'ember', 'fjord', 'glint', 'harbor', 'islet', 'juniper', 'kelp',
  'lumen', 'moraine', 'nimbus', 'orchard', 'pylon', 'quartz', 'ridge', 'sable', 'tundra', 'umber', 'vellum', 'willow',
  'xylem', 'yarrow', 'zenith', 'breeze', 'current', 'gale', 'squall'];

function sentences(seed: number, count: number): string {
  const next = random(seed);
  const word = (): string => WORDS[Math.floor(next() * WORDS.length)]!;
  return Array.from({ length: count }, () => {
    const words = Array.from({ length: 5 + Math.floor(next() * 12) }, word).join(' ');
    return words.charAt(0).toUpperCase() + words.slice(1) + '.';
  }).join(' ');
}

/** Prose of exactly `length` characters that does not end in white space. */
function exactly(length: number, seed: number, paragraphEvery = 0): string {
  let text = '';
  for (let i = 0; text.length < length; i += 1) {
    text += (i === 0 ? '' : paragraphEvery > 0 && i % paragraphEvery === 0 ? '\n\n' : ' ') + sentences(seed + i, 1);
  }
  return text.slice(0, length).replace(/\s$/, '.');
}

/** One word of `length` characters with nowhere to break. */
const unbroken = (start: string, length = 170): string => (start + 'Wordwithoutanybreak0123456789'.repeat(8)).slice(0, length);

const ALL_KINDS = ['site', 'docs', 'github', 'download', 'paper', 'video', 'community', 'social'];

/** A project with the given payload in every text field. */
function payloadEverywhere(id: string, status: string, p: Payload): Record<string, unknown> {
  return {
    id, name: p(`${id} name`), tagline: p('tagline'), summary: p(`${id} summary`),
    description: `${p('description')}\n\n${p('second paragraph')}`,
    audience: p('audience'), status, status_note: p('status_note'), category: p('category'),
    tags: [p('tag one'), p('tag two')], license: p('license'), install: p('install'),
    links: [
      { kind: p('kind'), label: p('link label'), url: p('link url') },
      { kind: 'docs', label: p('second link label'), url: 'https://zephyr.example/docs' },
    ],
    highlights: [{ value: p('value'), label: p('highlight label') }],
    features: [{ title: p('feature title'), text: p('feature text') }],
    image: p('image'), parent: p('parent'), updated: p('updated'), featured: true,
    [IGNORED_MARKER]: p(IGNORED_MARKER),
  };
}

/** An ordinary project: every field, lengths and counts varying with `n`. */
function ordinary(n: number, more: Record<string, unknown> = {}): Record<string, unknown> {
  const next = random(1000 + n);
  const pick = <T>(items: T[]): T => items[Math.floor(next() * items.length)]!;
  const id = `zephyr-${String(n).padStart(2, '0')}`;
  return {
    id,
    name: `Zephyr ${pick(['Gauge', 'Relay', 'Lattice', 'Harbor', 'Beacon', 'Ledger', 'Loom', 'Anvil'])} ${n}`,
    tagline: sentences(2000 + n, 1),
    summary: sentences(3000 + n, 1 + (n % 4)),
    description: exactly(300 + n * 90, 4000 + n, 3),
    audience: sentences(5000 + n, 1),
    status: pick(['released', 'beta', 'in_development', 'archived']),
    status_note: pick(['Version 2.4.1', 'Linux pilot', 'Closed preview', 'Read-only']),
    category: pick(['Research', 'Developer tool', 'Desktop app', 'Service', 'Security']),
    tags: Array.from({ length: n % 5 }, (_, i) => WORDS[(n + i * 7) % WORDS.length]),
    license: pick(['MIT', 'Apache-2.0', 'BSD-3-Clause']),
    install: `pip install ${id}`,
    links: Array.from({ length: n % 4 }, (_, i) => (
      { kind: ALL_KINDS[(n + i) % ALL_KINDS.length], label: `Link ${i + 1}`, url: `https://zephyr.example/${id}/${i}` })),
    highlights: Array.from({ length: n % 4 }, (_, i) => ({ value: String((n + 1) * 37 ** i), label: sentences(6000 + n + i, 1) })),
    features: Array.from({ length: n % 6 }, (_, i) => ({ title: `Feature ${i + 1}`, text: sentences(7000 + n * 10 + i, 1) })),
    image: null,
    parent: null,
    featured: n % 5 === 0,
    updated: `2026-${String((n % 12) + 1).padStart(2, '0')}-${String((n % 27) + 1).padStart(2, '0')}`,
    ...more,
  };
}

const RTL = {
  name: 'مشروع الرياح الغربية',
  tagline: 'أدوات مفتوحة المصدر لتشغيل النماذج على حاسوبك الخاص.',
  summary: 'هذا النص مكتوب من اليمين إلى اليسار فقط. זהו טקסט בעברית שנכתב מימין לשמאל בלבד.',
  description: 'فقرة أولى طويلة نسبيا تشرح ما يفعله المشروع ولمن هو موجه وكيف يمكن استخدامه اليوم.\n\nפסקה שנייה בעברית שמסבירה מה הפרויקט עושה ולמי הוא מיועד.',
  audience: 'للباحثين والمهندسين والطلاب.',
  status: 'قيد المراجعة',
  status_note: 'الإصدار التجريبي الثالث',
  category: 'بحث علمي',
  tags: ['بحث', 'أدوات', 'מחקר'],
  license: 'رخصة مفتوحة',
  install: 'تثبيت الرياح --الكل',
  links: [{ kind: 'docs', label: 'الوثائق', url: 'https://zephyr.example/ar/الوثائق' }, { kind: 'site', label: 'אתר הבית', url: 'https://zephyr.example/he' }],
  highlights: [{ value: '٤٢', label: 'نموذجا مدعوما' }, { value: '3.5 جيجا', label: 'حجم التنزيل' }],
  features: [{ title: 'سريع', text: 'يعمل على حاسوب محمول عادي.' }, { title: 'פשוט', text: 'קובץ הגדרות אחד בלבד.' }],
};

function hostile40(): unknown {
  const projects: Record<string, unknown>[] = [
    // The most a project may hold: 12 tags, 12 links of every kind, 6 highlights, 16 features, a picture that loads.
    ordinary(0, {
      id: 'zephyr-core', name: 'Zephyr Core', status: 'released', featured: true, image: 'favicon.svg',
      tags: Array.from({ length: 12 }, (_, i) => `tag-${WORDS[i]}`),
      links: [...ALL_KINDS, 'other', 'SITE', '', 'constructor'].map((kind, i) => (
        { kind, label: `${kind || 'Kindless'} link ${i + 1}`, url: `https://zephyr.example/core/${i}` })),
      highlights: ['1', '22', '333', '4444', '55555', '3.32 GB'].map((value, i) => ({ value, label: sentences(8000 + i, 1) })),
      features: Array.from({ length: 16 }, (_, i) => ({ title: `Core feature ${i + 1}`, text: sentences(8100 + i, 1 + (i % 3)) })),
    }),
    // Every field at its longest: name 120, tagline 200, summary 600, description 6000, audience 300, note 120, id 40.
    ordinary(1, {
      id: 'zephyr-max-0123456789-abcdefghijklmnopqr', name: exactly(120, 11), tagline: exactly(200, 12),
      summary: exactly(600, 13), description: exactly(6000, 14, 4), audience: exactly(300, 15),
      status: 'beta', status_note: exactly(120, 16), featured: true,
      tags: Array.from({ length: 12 }, (_, i) => sentences(8200 + i, 1).slice(0, 24).trim()),
      links: Array.from({ length: 12 }, (_, i) => (
        { kind: ALL_KINDS[i % 8], label: exactly(60, 8300 + i), url: `https://zephyr.example/max/${'segment/'.repeat(i + 1)}${i}` })),
      highlights: Array.from({ length: 6 }, (_, i) => ({ value: `${i + 1}${'0'.repeat(i * 3)} units`, label: exactly(80, 8400 + i) })),
      features: Array.from({ length: 16 }, (_, i) => ({ title: exactly(40, 8500 + i), text: exactly(240, 8600 + i) })),
    }),
    // HTML, <script> and <img onerror> in every text field.
    payloadEverywhere('zephyr-html', 'released', html),
    payloadEverywhere('zephyr-script', 'in_development', script),
    payloadEverywhere('zephyr-onerror', imgOnError('status'), imgOnError),
    payloadEverywhere('zephyr-breakout', 'archived', breakout),
    // Links that must not be clickable, and links of every wrong shape.
    ordinary(6, {
      id: 'zephyr-unsafe-links', name: 'Unsafe links', status: 'released',
      links: UNSAFE_URLS.map((url, i) => ({ kind: ALL_KINDS[i % 8], label: `Unsafe link ${i + 1}`, url })),
    }),
    ordinary(7, {
      id: 'zephyr-odd-links', name: 'Odd links', status: 'beta',
      links: [
        null, 'https://zephyr.example/a-string-not-an-object', 42, [], {},
        { kind: 'docs', url: 'https://zephyr.example/no-label' },
        { kind: 'paper', label: 'A label without an address' },
        { kind: 'video', label: 'https://zephyr.example/label-is-the-address', url: 'https://zephyr.example/label-is-the-address' },
        { label: 808, url: 'mailto:hello@zephyr.example?subject=<b>Hello</b>' },
        { kind: 'github', label: unbroken('Linklabel'), url: `https://zephyr.example/${unbroken('address')}` },
        { kind: 'site', label: 'UPPER CASE SCHEME', url: 'HTTPS://ZEPHYR.EXAMPLE/UPPER' },
        { kind: 'site', label: 'An address with a quote in it', url: `https://zephyr.example/"onmouseover="${JS}` },
      ],
    }),
    // Pictures: nothing but a file next to site.json may be requested, and a broken one leaves no box.
    ordinary(8, { id: 'zephyr-image-javascript', name: 'Image javascript', status: 'released', image: `javascript:${JS}` }),
    ordinary(9, {
      id: 'zephyr-image-data', name: 'Image data', status: 'released',
      image: `data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" onload="${JS}"/>`,
    }),
    ordinary(10, { id: 'zephyr-image-vbscript', name: 'Image vbscript', status: 'beta', image: 'vbscript:msgbox("XSS")' }),
    ordinary(11, { id: 'zephyr-image-mixed-case', name: 'Image mixed case', status: 'beta', image: ` JaVaScRiPt:${JS}` }),
    ordinary(12, { id: 'zephyr-image-remote', name: 'Image on another site', status: 'released', image: 'https://example.com/x.png' }),
    ordinary(13, { id: 'zephyr-image-cdn', name: 'Image protocol-relative', status: 'archived', image: '//cdn.example.net/zephyr/x.png' }),
    ordinary(14, { id: 'zephyr-image-port', name: 'Image on another port', status: 'archived', image: 'http://127.0.0.1:1/x.png' }),
    ordinary(15, { id: 'zephyr-image-missing', name: 'Image missing', status: 'released', featured: true, image: 'images/missing-zephyr.png' }),
    ordinary(16, { id: 'zephyr-image-not-an-image', name: 'Image that is no image', status: 'in_development', image: 'index.html' }),
    // 170 characters without a break in every field that takes text.
    {
      id: 'zephyr-unbroken', name: unbroken('Name'), tagline: unbroken('Tagline'), summary: unbroken('Summary'),
      description: `${unbroken('Description')}\n\n${unbroken('Seconddescription', 400)}`, audience: unbroken('Audience'),
      status: unbroken('Status'), status_note: unbroken('Statusnote'), category: unbroken('Category'),
      tags: [unbroken('Tag'), unbroken('Othertag')], license: unbroken('License'),
      install: unbroken('install'), parent: unbroken('parent'), updated: unbroken('updated'),
      links: [{ kind: unbroken('kind'), label: unbroken('Label'), url: unbroken('https://zephyr.example/') }],
      highlights: [{ value: unbroken('Value'), label: unbroken('Highlightlabel') }, { value: unbroken('9', 40), label: 'Short label' }],
      features: [{ title: unbroken('Featuretitle'), text: unbroken('Featuretext') }],
      featured: true,
    },
    // Right-to-left only, then a mix of scripts with no spaces, joined emoji, stacked marks and direction overrides.
    { id: 'zephyr-rtl', ...RTL, featured: false, updated: '2026-03-09' },
    {
      id: 'zephyr-scripts', name: '日本語のプロジェクト名とҚазақша атау 👩‍👩‍👧‍👦🏳️‍🌈', status: 'released',
      tagline: '这是一个没有任何空格的很长的中文标语'.repeat(8),
      summary: `Z̸̢͓̈́a̵̛͖l̶̰̈́g̷̣̈o̴͈͝ text, zero​width​spaces, a non breaking space and an override ‮evitagen‬ in one line.`,
      description: 'ไม่มีการเว้นวรรคในภาษาไทยข้อความนี้ยาวพอสมควรเพื่อทดสอบการตัดบรรทัด'.repeat(6),
      category: 'Қолданба · приложение', tags: ['日本語', 'ქართული', 'հայերեն', '한국어', 'ελληνικά'],
      install: 'curl -fsSL https://zephyr.example/install.sh | sh -s -- --prefix "$HOME/.zephyr" --channel nightly\nzephyr init --yes',
    },
    // Duplicate ids: every card stays on the home page.
    ordinary(20, { id: 'zephyr-duplicate', name: 'Duplicate id, first', status: 'released' }),
    ordinary(21, { id: 'zephyr-duplicate', name: 'Duplicate id, second', status: 'beta', parent: 'zephyr-duplicate' }),
    // Values of the wrong type.
    {
      id: 2026, name: 404, status: 0, tagline: 3.14, summary: 1234567890, status_note: 7, category: 5, license: 2,
      install: 99, updated: 20261130, tags: 'not-a-list', links: { kind: 'docs', label: 'Not a list', url: 'https://zephyr.example' },
      highlights: 'not-a-list', features: 12, image: 404, parent: 2026, featured: 'true',
      description: { text: 'An object, not text' }, audience: ['A list, not text'],
      ['__proto__']: { name: IGNORED_MARKER, featured: true }, constructor: { name: IGNORED_MARKER },
    },
    // Parents: itself, a cycle of two, a chain, a parent that does not exist, a parent with several children.
    ordinary(23, { id: 'zephyr-self', name: 'Its own parent', status: 'released', parent: 'zephyr-self' }),
    ordinary(24, { id: 'zephyr-cycle-a', name: 'Cycle A', status: 'beta', parent: 'zephyr-cycle-b' }),
    ordinary(25, { id: 'zephyr-cycle-b', name: 'Cycle B', status: 'beta', parent: 'zephyr-cycle-a' }),
    ordinary(26, { id: 'zephyr-child', name: 'Child of the core', status: 'in_development', parent: 'zephyr-core' }),
    ordinary(27, { id: 'zephyr-grandchild', name: 'Grandchild of the core', status: 'archived', parent: 'zephyr-child' }),
    ordinary(28, { id: 'zephyr-second-child', name: 'Second child of the core', status: 'released', parent: ' zephyr-core ' }),
    ordinary(29, { id: 'zephyr-orphan', name: 'Orphan', status: 'beta', parent: 'no-such-project' }),
    // Statuses nobody listed.
    ordinary(30, { id: 'zephyr-status-sunset', name: 'Status sunset', status: 'sunset_2027', status_note: '' }),
    // Single line breaks inside a text are line breaks on the page; only an empty line starts a paragraph.
    ordinary(31, {
      id: 'zephyr-line-breaks', name: 'Line breaks, and a status in upper case', status: 'RELEASED',
      tagline: 'First line of the tagline\nsecond line of the tagline',
      summary: 'A summary in three lines:\nthis is the second\nand this the third.',
      description: 'Paragraph one, line one\nparagraph one, line two\n\nParagraph two, line one\nparagraph two, line two',
      audience: 'People who write\none thought per line',
      status_note: 'Version 3\nsecond line of the note',
      install: 'zephyr fetch --all\nzephyr build',
      features: [{ title: 'Kept', text: 'One line\nand another' }, { title: 'Plain', text: 'A single line.' }],
    }),
    ordinary(32, { id: 'zephyr-status-padded', name: 'Status with spaces around', status: '  beta  ' }),
    ordinary(33, { id: 'constructor', name: 'Status named like a built-in', status: 'constructor', category: 'toString' }),
    { id: 'zephyr-status-empty', name: 'Status empty', status: '', summary: 'The status is an empty string.' },
    // The four ways a field can be absent, and a fifth: nothing but white space.
    { id: 'zephyr-absent-missing', name: 'Absent: missing', status: 'released' },
    {
      id: 'zephyr-absent-none', name: 'Absent: none', status: 'beta', tagline: null, summary: null, description: null,
      audience: null, status_note: null, category: null, tags: null, license: null, install: null, links: null,
      highlights: null, features: null, image: null, parent: null, featured: null, updated: null,
    },
    {
      id: 'zephyr-absent-empty-text', name: 'Absent: empty text', status: 'in_development', tagline: '', summary: '',
      description: '', audience: '', status_note: '', category: '', tags: '', license: '', install: '', links: '',
      highlights: '', features: '', image: '', parent: '', featured: '', updated: '',
    },
    {
      id: 'zephyr-absent-empty-list', name: 'Absent: empty list', status: 'archived', tagline: [], summary: [],
      description: [], audience: [], status_note: [], category: [], tags: [], license: [], install: [], links: [],
      highlights: [], features: [], image: [], parent: [], featured: [], updated: [],
    },
    {
      id: 'zephyr-absent-blank', name: '  Absent:\twhite space  ', status: 'released', tagline: '   ', summary: '\n\n',
      description: ' \n\n \n\n ', audience: '\t', status_note: ' ', category: ' ', tags: ['', ' ', null, [], {}], license: ' ',
      install: ' ', links: [{}, { kind: 'docs' }, { label: ' ', url: ' ' }, null], highlights: [{}, { value: '', label: null }, null],
      features: [{ title: ' ', text: '' }, {}, null], image: ' ', parent: ' ', updated: ' ',
    },
  ];

  return {
    schema: 1,
    [IGNORED_MARKER]: imgOnError(IGNORED_MARKER),
    company: {
      // 60 characters, the longest a company name may be.
      name: 'Zephyr Works Cooperative for Open Research and Field Tooling',
      tagline: `${html('company tagline')} ${exactly(200, 21)}`.slice(0, 200).trim(),
      about: [script('company about'), imgOnError('company about'), exactly(1050, 22, 3), 'Write to:\n1 Windy Lane\nZephyr City', unbroken('About')].join('\n\n'),
      contact: { email: `javascript:${JS}//@zephyr.example`, [IGNORED_MARKER]: IGNORED_MARKER },
      links: [
        { kind: 'github', label: 'Source code', url: 'https://zephyr.example/source' },
        { kind: 'site', label: 'Company javascript link', url: `javascript:${JS}` },
        { kind: 'docs', label: 'Company data link', url: `data:text/html,<script>${JS}</script>` },
        { kind: 'video', label: 'Company vbscript link', url: 'vbscript:msgbox("XSS")' },
        { kind: 'social', label: 'Company mixed-case link', url: ` JaVaScRiPt:${JS}` },
        { kind: imgOnError('company kind'), label: imgOnError('company link label'), url: imgOnError('company link url') },
        { kind: 'community', label: 'Write to us', url: 'mailto:hello@zephyr.example' },
      ],
      [IGNORED_MARKER]: IGNORED_MARKER,
    },
    projects,
  };
}

/** Half of a surrogate pair: text that cannot be percent-encoded, so an id with it cannot be written into an address. */
export const LONE_SURROGATE = '\ud800';

/**
 * Ids the brief rules out (it promises a-z, 0-9 and "-", unique), in case hidden data holds one anyway.
 * Each project still has its card, and its page at the address built from its id exactly as the file
 * writes it as well as at the address its card links to. The one id that cannot be an address at all
 * keeps its card, without a link, and costs no other project anything.
 * Two pairs are an id and its own percent-encoding ("50%" and "50%25", "kestrel pair" and
 * "kestrel%20pair"): the link of each card must open its own project, not the other of the pair.
 */
function oddIds(): unknown {
  const project = (id: string, name: string, more: Record<string, unknown> = {}): Record<string, unknown> => ({
    id, name, status: 'released', summary: `${name}: the page of a project whose id is not what the format promises.`, ...more,
  });
  return {
    company: { name: 'Kestrel Forge', tagline: 'Field tools with identifiers nobody planned for.' },
    projects: [
      project('50%', 'Percent sign', { featured: true, tagline: 'Not a percent-encoding at all.' }),
      project('a%20b', 'Percent-encoded space', { status: 'beta' }),
      project('a/b', 'Slash inside'),
      project('#/', 'Hash and slash', { status: 'in_development', parent: 'a/b' }),
      project('<b>id</b>', 'Markup', { parent: '50%' }),
      project('  kestrel-padded  ', 'White space around', { status: 'beta', parent: ' <b>id</b> ' }),
      project('Kestrel-Case', 'Upper case', { status: 'archived' }),
      project('kestrel-case', 'Lower case', { parent: 'Kestrel-Case' }),
      project('kestrel-tail', 'No closing slash'),
      project('kestrel-tail/', 'Closing slash', { status: 'sunset', parent: 'kestrel-tail' }),
      project('жоба қ?x=1&y=2', 'Other scripts, a space and a query', { status: 'beta' }),
      project('50%25', 'The percent-encoding of another id', { status: 'archived', parent: '50%' }),
      project('kestrel pair', 'A space inside', { status: 'beta' }),
      project('kestrel%20pair', 'The percent-encoding of the id with a space', { parent: 'kestrel pair' }),
      project(`kestrel${LONE_SURROGATE}lone`, 'Half a surrogate pair', { featured: true, parent: '#/' }),
    ],
  };
}

export const datasets: Dataset[] = [
  { name: 'public', data: readJson('../../public/site.json') },
  { name: 'stress', data: readJson('../fixtures/site.stress.json') },
  { name: 'hostile-40', data: hostile40() },
  { name: 'odd-ids', data: oddIds() },
  { name: 'one', data: { company: { name: 'Solo Works' }, projects: [{ id: 'only-one', name: 'Only project', status: 'released' }] } },
];
