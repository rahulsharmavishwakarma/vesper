import { expect, test } from '@playwright/test';

test.use({ reducedMotion: 'reduce', actionTimeout: 10_000 });

const appNav = (page) => page.getByRole('navigation', { name: 'Application', exact: true });
const navigate = (page, name) => appNav(page).getByRole('button', { name, exact: true }).click();
const box = async (locator) => {
  const rect = await locator.boundingBox();
  expect(rect).not.toBeNull();
  return rect;
};

test('Recent rows keep the review label on the date line', async ({ page }) => {
  await page.goto('/tests/interaction-preview.html');
  const row = page.locator('.recent-panel .session-meta').first();
  const date = await box(row.locator('time'));
  const label = await box(row.locator('.review-ok'));
  expect(Math.abs(date.y + date.height / 2 - (label.y + label.height / 2))).toBeLessThanOrEqual(1);
});

test('The recorder icon stays beside a heading that wraps', async ({ page }) => {
  await page.goto('/tests/interaction-preview.html');
  await page.getByRole('button', { name: 'Record', exact: true }).click();
  await page.getByRole('button', { name: 'Stop and transcribe' }).click();
  const heading = page.locator('.recorder-label');
  await expect(heading).toHaveText('Ready for another recording');
  const icon = await box(page.locator('.recorder-heading > .icon'));
  const text = await box(heading);
  // Two lines of heading, with the icon to its left on the first line.
  expect(text.height).toBeGreaterThan(50);
  expect(icon.x + icon.width).toBeLessThanOrEqual(text.x);
  expect(icon.y).toBeGreaterThanOrEqual(text.y);
  expect(icon.y + icon.height).toBeLessThanOrEqual(text.y + text.height / 2 + 2);
});

test('An opened recording aligns its panes and leaves no blank band', async ({ page }) => {
  await page.goto('/tests/interaction-preview.html');
  await navigate(page, 'History');
  await page.locator('.session-button').first().click();
  const heard = await box(page.locator('.session-editor .col .raw'));
  const polished = await box(page.locator('.session-editor .col textarea'));
  expect(Math.abs(heard.y - polished.y)).toBeLessThanOrEqual(1);
  const editor = await box(page.locator('.session-editor'));
  const details = await box(page.locator('.session-editor button', { hasText: 'Details' }));
  expect(editor.y + editor.height - (details.y + details.height)).toBeLessThanOrEqual(48);
});

test('Settings keeps its tabs, headings and app navigation readable at every width', async ({
  page,
}) => {
  await page.goto('/tests/interaction-preview.html');
  await navigate(page, 'Settings');
  const tabs = page.getByRole('navigation', { name: 'Settings sections' });
  for (const width of [360, 414, 700, 760, 1280]) {
    await page.setViewportSize({ width, height: 700 });
    // The tab row never overlaps the section under it.
    const row = await box(tabs);
    const content = await box(page.locator('.settings-content'));
    expect(content.y, `content under tabs at ${width}`).toBeGreaterThanOrEqual(row.y + row.height);
    // Every section's first group starts at the same height.
    const tops = [];
    for (const name of ['Dictation', 'Vocabulary', 'Projects', 'Privacy']) {
      await tabs.getByRole('button', { name, exact: true }).click();
      const label = page.locator('.settings-content h3:visible').first();
      tops.push(Math.round((await box(label)).y));
    }
    if (width > 480)
      expect(Math.max(...tops) - Math.min(...tops), `group tops at ${width}`).toBeLessThanOrEqual(
        1,
      );
    // The top bar shows each destination; the side rail shows its icon.
    for (const name of ['Dictate', 'History', 'Models', 'Settings']) {
      const button = appNav(page).getByRole('button', { name, exact: true });
      const shown = await button.evaluate((el) => {
        const visible = (node) => {
          const rect = node.getBoundingClientRect();
          return rect.width > 4 && rect.height > 4 && getComputedStyle(node).display !== 'none';
        };
        return visible(el.querySelector('.icon')) || visible(el.querySelector('span'));
      });
      expect(shown, `${name} visible at ${width}`).toBe(true);
    }
  }
});

test('The sidebar logo stays inside the sidebar at medium widths', async ({ page }) => {
  await page.goto('/tests/interaction-preview.html');
  for (const width of [701, 760, 1050, 1280]) {
    await page.setViewportSize({ width, height: 700 });
    const sidebar = await box(page.locator('.sidebar'));
    const logo = await box(page.locator('.brand > .brand-logo'));
    expect(sidebar.x + sidebar.width - (logo.x + logo.width), `at ${width}`).toBeGreaterThanOrEqual(
      8,
    );
  }
});
