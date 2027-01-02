#!/usr/bin/env node
// Assembles the GitHub Pages site (issue #329): copies `site/`, adds the app's
// Bricolage Grotesque font with its licence, writes `benchmarks.json` for the
// landing page from Vesper's own evidence in models/recommendations.json, and
// renders CHANGELOG.md into `changelog/index.html` (issue #519).
// pages.yml runs this, then adds the release feeds to the same directory.
//
//   node scripts/build-site.mjs --out=_site
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPOSITORY = 'https://github.com/rahulsharmavishwakarma/vesper';
const FONT_FILES = ['bricolage-grotesque.ttf', 'bricolage-OFL.txt'];

/**
 * The landing page's benchmark data: only results Vesper measured itself
 * through the application with an explicit language, and only those that met
 * the quality bar. Published leaderboard figures stay separate and labelled.
 */
export function landingBenchmarks(recommendations, catalog) {
  const names = new Map((catalog.models ?? []).map((m) => [m.id, m.name]));
  const name = (id) => names.get(id) ?? id;
  const runs = recommendations.local?.runs ?? {};
  const results = [];
  for (const [id, byLanguage] of Object.entries(recommendations.local?.results ?? {})) {
    for (const [language, r] of Object.entries(byLanguage)) {
      if (!r.passed) continue;
      if (![r.wer, r.ms, r.peakMemoryGb].every(Number.isFinite)) continue;
      results.push({
        model: name(id),
        id,
        language,
        wer: r.wer,
        ms: r.ms,
        peakMemoryGb: r.peakMemoryGb,
        run: r.run,
      });
    }
  }
  results.sort((a, b) => a.language.localeCompare(b.language) || a.wer - b.wer);

  const used = [...new Set(results.map((r) => r.run))].map((key) => runs[key]).filter(Boolean);
  const unique = (values) => [...new Set(values.filter(Boolean))];
  const hardware = unique(used.map((r) => r.hardware));
  const dates = unique(used.map((r) => r.date)).sort();
  const recordings = unique(used.map((r) => Number(/^(\d+)\s/.exec(r.label ?? '')?.[1]) || null));

  const display = new Intl.DisplayNames(['en'], { type: 'language' });
  const codes = [...new Set(results.map((r) => r.language))].sort((a, b) =>
    a === 'en' ? -1 : b === 'en' ? 1 : display.of(a).localeCompare(display.of(b)),
  );
  const languages = Object.fromEntries(codes.map((code) => [code, display.of(code)]));

  // Leaderboard averages only (not makers' own claims), for models on the page.
  const onPage = new Set(results.map((r) => r.id));
  const board = Object.entries(recommendations.published ?? {})
    .filter(
      ([id, byLanguage]) =>
        onPage.has(id) && byLanguage.en?.source === 'leaderboard' && byLanguage.en.metric === 'wer',
    )
    .map(([id, byLanguage]) => ({
      model: name(id),
      wer: byLanguage.en.value,
      set: byLanguage.en.set,
      url: byLanguage.en.url,
    }))
    .sort((a, b) => a.wer - b.wer);

  return {
    hardware: hardware.length === 1 ? hardware[0] : null,
    date: dates.at(-1) ?? null,
    recordings: recordings.length === 1 ? recordings[0] : null,
    languages,
    results: results.map(({ run: _run, ...r }) => r),
    published: board.length
      ? {
          note: `Open ASR Leaderboard, ${unique(board.map((b) => b.set)).join('; ')}`,
          url: board[0].url,
          english: board.map(({ model, wer }) => ({ model, wer })),
        }
      : null,
  };
}

const escapeHtml = (text) =>
  text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** Code spans, links and bold: the inline Markdown the changelog uses. */
function inlineHtml(text) {
  return text
    .split(/(`[^`]+`)/)
    .map((part) => {
      if (/^`[^`]+`$/.test(part)) return `<code>${escapeHtml(part.slice(1, -1))}</code>`;
      return escapeHtml(part)
        .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, target) => {
          // Paths in the changelog are relative to the repository, not the site.
          const url = /^https:\/\//.test(target) ? target : `${REPOSITORY}/blob/main/${target}`;
          return `<a href="${url}">${label}</a>`;
        })
        .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    })
    .join('');
}

/** The page anchor for a version: `0.1.4` is `v0-1-4`, which the app links to. */
export const changelogAnchor = (version) =>
  /^\d/.test(version) ? `v${version.replaceAll('.', '-')}` : version.toLowerCase();

/** Reads the Keep a Changelog subset CHANGELOG.md uses. Anything else fails the
 * build, so an entry is never published half-rendered or dropped. */
export function parseChangelog(markdown) {
  const releases = [];
  let release = null;
  let block = null;
  for (const [index, line] of markdown.split(/\r?\n/).entries()) {
    const fail = () => {
      throw new Error(`CHANGELOG.md line ${index + 1} is not supported: ${line}`);
    };
    if (line.startsWith('## ')) {
      const heading = /^## \[([^\]]+)\](?: - (\d{4}-\d{2}-\d{2}))?$/.exec(line) ?? fail();
      release = { version: heading[1], date: heading[2] ?? null, blocks: [] };
      releases.push(release);
      block = null;
    } else if (!release || /^\[[^\]]+\]:\s/.test(line)) {
      continue; // The introduction and the link definitions.
    } else if (!line.trim()) {
      if (block?.type !== 'list') block = null;
    } else if (line.startsWith('### ')) {
      release.blocks.push({ type: 'heading', text: line.slice(4).trim() });
      block = null;
    } else if (line.startsWith('- ')) {
      if (block?.type !== 'list') release.blocks.push((block = { type: 'list', items: [] }));
      block.items.push(line.slice(2).trim());
    } else if (/^ {2}[^\s-]/.test(line) && block?.type === 'list') {
      block.items[block.items.length - 1] += ` ${line.trim()}`;
    } else if (/^[^\s#>|*+-]/.test(line) && !/^(\d+\.\s|```)/.test(line)) {
      if (block?.type !== 'text') release.blocks.push((block = { type: 'text', text: '' }));
      block.text = `${block.text} ${line.trim()}`.trim();
    } else fail();
  }
  return releases.filter((r) => r.blocks.length);
}

export function changelogHtml(releases) {
  const format = new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'UTC' });
  return releases
    .map(({ version, date, blocks }) => {
      const id = changelogAnchor(version);
      const detail = date
        ? `<time datetime="${date}">${format.format(new Date(`${date}T00:00:00Z`))}</time>`
        : 'Not in a stable release yet. Beta builds may include these changes.';
      const body = blocks.map((b) => {
        if (b.type === 'heading') return `<h3>${inlineHtml(b.text)}</h3>`;
        if (b.type === 'text') return `<p>${inlineHtml(b.text)}</p>`;
        return `<ul>\n${b.items.map((item) => `<li>${inlineHtml(item)}</li>`).join('\n')}\n</ul>`;
      });
      return `<section class="release" id="${id}" aria-labelledby="${id}-title">
<div class="release-head"><h2 id="${id}-title"><a href="#${id}">${escapeHtml(version)}</a></h2><p>${detail}</p></div>
<div class="release-body">
${body.join('\n')}
</div>
</section>`;
    })
    .join('\n');
}

/** Fills the changelog template. Its tokens, base styles and bird come from the
 * landing page, so the two pages cannot drift apart. */
export function changelogPage(template, landing, markdown) {
  const take = (pattern, what) => {
    const found = pattern.exec(landing)?.[1];
    if (!found) throw new Error(`site/index.html has no ${what} for the changelog page`);
    return found;
  };
  const slots = {
    styles: take(/<style>\n([\s\S]*?)\/\* -+ Nav -+ \*\//, 'base styles').replaceAll(
      './assets/',
      '../assets/',
    ),
    bird: take(/<template id="bird-tpl">\s*([\s\S]*?)\s*<\/template>/, 'bird'),
    releases: changelogHtml(parseChangelog(markdown)),
  };
  return template.replace(/\{\{(\w+)\}\}/g, (_, slot) => {
    if (!(slot in slots)) throw new Error(`Unknown changelog slot: ${slot}`);
    return slots[slot];
  });
}

export function buildSite(out, root = ROOT) {
  fs.rmSync(out, { recursive: true, force: true });
  fs.cpSync(path.join(root, 'site'), out, { recursive: true });
  const assets = path.join(out, 'assets');
  fs.mkdirSync(assets, { recursive: true });
  for (const file of FONT_FILES)
    fs.copyFileSync(path.join(root, 'apps/desktop/src/assets', file), path.join(assets, file));
  const read = (file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
  const data = landingBenchmarks(read('models/recommendations.json'), read('models/catalog.json'));
  if (!data.results.length) throw new Error('No passing benchmark results to publish');
  fs.writeFileSync(path.join(out, 'benchmarks.json'), `${JSON.stringify(data, null, 2)}\n`);
  const text = (file) => fs.readFileSync(path.join(root, file), 'utf8');
  fs.writeFileSync(
    path.join(out, 'changelog/index.html'),
    changelogPage(text('site/changelog/index.html'), text('site/index.html'), text('CHANGELOG.md')),
  );
  return data;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = process.argv.slice(2).find((a) => a.startsWith('--out='));
  if (!arg) throw new Error('Usage: node scripts/build-site.mjs --out=DIR');
  const out = path.resolve(arg.slice('--out='.length));
  const data = buildSite(out);
  console.log(
    `Site: ${out} (${data.results.length} benchmark results in ${Object.keys(data.languages).length} languages)`,
  );
}
