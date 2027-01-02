import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  buildSite,
  changelogAnchor,
  changelogHtml,
  landingBenchmarks,
  parseChangelog,
} from './build-site.mjs';

const catalog = {
  models: [
    { id: 'maker/a', name: 'Maker A' },
    { id: 'maker/b', name: 'Maker B' },
  ],
};
const run = {
  label: '100 held-out FLEURS recordings',
  hardware: 'Synthetic Mac, 16 GB',
  date: '2026-01-02',
};
const evidence = {
  local: {
    runs: { 'en-1': run, 'de-1': { ...run, date: '2026-01-03' } },
    results: {
      'maker/a': {
        en: { run: 'en-1', wer: 5, ms: 40, peakMemoryGb: 1, passed: true, cer: 2 },
        de: {
          run: 'de-1',
          wer: 30,
          ms: 50,
          peakMemoryGb: 1,
          passed: false,
          why: 'more than 20% of words were wrong',
        },
      },
      'maker/b': { en: { run: 'en-1', wer: 4, ms: 900, peakMemoryGb: 2, passed: true } },
    },
    automatic: { 'maker/a': { en: { run: 'en-1', wer: 1, ms: 1, peakMemoryGb: 1, passed: true } } },
  },
  published: {
    'maker/a': {
      en: {
        metric: 'wer',
        value: 6,
        source: 'leaderboard',
        set: 'English average, 1 Jan 2026',
        url: 'https://example.com/board',
      },
    },
    'maker/b': {
      en: {
        metric: 'wer',
        value: 3,
        source: 'maker',
        set: 'Model card',
        url: 'https://example.com/card',
      },
    },
  },
};

test('only passing, explicit-language results are published, with catalog names', () => {
  const data = landingBenchmarks(evidence, catalog);
  assert.deepEqual(
    data.results.map((r) => [r.model, r.language, r.wer]),
    [
      ['Maker B', 'en', 4],
      ['Maker A', 'en', 5],
    ],
  );
  assert.ok(data.results.every((r) => !('cer' in r) && !('run' in r) && !('why' in r)));
  assert.deepEqual(data.languages, { en: 'English' });
});

test('the run envelope is stated only when every published result shares it', () => {
  const data = landingBenchmarks(evidence, catalog);
  assert.equal(data.hardware, 'Synthetic Mac, 16 GB');
  assert.equal(data.recordings, 100);
  assert.equal(data.date, '2026-01-02');
  const mixed = structuredClone(evidence);
  mixed.local.runs['en-2'] = { ...run, hardware: 'Other Mac' };
  mixed.local.results['maker/b'].en.run = 'en-2';
  assert.equal(landingBenchmarks(mixed, catalog).hardware, null);
});

test('published figures are leaderboard averages only, kept apart from measurements', () => {
  const data = landingBenchmarks(evidence, catalog);
  assert.deepEqual(data.published.english, [{ model: 'Maker A', wer: 6 }]);
  assert.match(data.published.note, /^Open ASR Leaderboard, English average/);
});

test('English comes first, then languages by name', () => {
  const many = structuredClone(evidence);
  many.local.results['maker/a'].fr = { run: 'en-1', wer: 7, ms: 40, peakMemoryGb: 1, passed: true };
  many.local.results['maker/a'].de.passed = true;
  // English, then French before German.
  assert.deepEqual(Object.keys(landingBenchmarks(many, catalog).languages), ['en', 'fr', 'de']);
});

test('the assembled site has the page, the font and benchmarks from the real evidence', () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'vesper-site-'));
  try {
    const data = buildSite(out);
    assert.ok(fs.existsSync(path.join(out, 'index.html')));
    assert.ok(fs.existsSync(path.join(out, 'assets/bricolage-grotesque.ttf')));
    assert.ok(fs.existsSync(path.join(out, 'assets/bricolage-OFL.txt')));
    const written = JSON.parse(fs.readFileSync(path.join(out, 'benchmarks.json'), 'utf8'));
    assert.deepEqual(written, data);
    assert.ok(written.results.length > 0 && written.results.every((r) => Number.isFinite(r.wer)));
    // The site must never claim the release feeds; pages.yml adds those.
    for (const feed of ['latest.json', 'beta.json', 'nightly.json'])
      assert.ok(!fs.existsSync(path.join(out, feed)));
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});

const changelog = `# Changelog

Introduction, not published.

## [Unreleased]

## [0.2.0] - 2026-02-03

Two lines of
summary.

### Added

- **Bold** and \`code **kept** <b>\` in an entry that
  wraps, with [a guide](docs/guide.md) and [a site](https://example.com/a).

- After a blank line, <script> is text.

## [0.1.0] - 2026-01-02

### Fixed

- One fix.

[0.2.0]: https://example.com/0.2.0
`;

test('changelog versions keep their order, dates and stable anchors', () => {
  const releases = parseChangelog(changelog);
  assert.deepEqual(
    releases.map((r) => [changelogAnchor(r.version), r.date]),
    [
      ['v0-2-0', '2026-02-03'],
      ['v0-1-0', '2026-01-02'],
    ],
  );
  assert.equal(changelogAnchor('Unreleased'), 'unreleased');
  const html = changelogHtml(releases);
  assert.match(html, /id="v0-2-0"/);
  assert.match(html, /<time datetime="2026-02-03">3 February 2026<\/time>/);
  assert.doesNotMatch(html, /Introduction|example\.com\/0\.2\.0/);
});

test('changelog entries render inline Markdown, join wrapped lines and escape HTML', () => {
  const html = changelogHtml(parseChangelog(changelog));
  assert.match(html, /<p>Two lines of summary\.<\/p>/);
  assert.match(
    html,
    /<strong>Bold<\/strong> and <code>code \*\*kept\*\* &lt;b&gt;<\/code> in an entry that wraps/,
  );
  assert.match(html, /href="https:\/\/github\.com\/[^"]+\/blob\/main\/docs\/guide\.md"/);
  assert.match(html, /href="https:\/\/example\.com\/a"/);
  assert.match(html, /&lt;script&gt; is text/);
  assert.equal(html.match(/<ul>/g).length, 2);
});

test('unsupported changelog Markdown fails the build instead of being dropped', () => {
  for (const line of ['  - nested', '1. numbered', '> quote', '```', '| a | b |', '#### deep'])
    assert.throws(
      () => parseChangelog(`## [0.1.0] - 2026-01-02\n\n- item\n${line}\n`),
      /line 4 is not supported/,
      line,
    );
  assert.throws(() => parseChangelog('## 0.1.0\n'), /line 1 is not supported/);
});

test('the built changelog page lists every released version with no empty slots', () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'vesper-changelog-'));
  try {
    buildSite(out);
    const html = fs.readFileSync(path.join(out, 'changelog/index.html'), 'utf8');
    const versions = [...fs.readFileSync('CHANGELOG.md', 'utf8').matchAll(/^## \[(\d[^\]]*)\]/gm)];
    assert.ok(versions.length >= 4);
    for (const [, version] of versions)
      assert.ok(html.includes(`id="${changelogAnchor(version)}"`), version);
    assert.doesNotMatch(html, /\{\{\w+\}\}/);
    assert.match(html, /url\("\.\.\/assets\/bricolage-grotesque\.ttf"\)/);
    assert.match(html, /class="bird"/);
    const landing = fs.readFileSync(path.join(out, 'index.html'), 'utf8');
    assert.match(landing, /href="\.\/changelog\/">Changelog</);
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});
