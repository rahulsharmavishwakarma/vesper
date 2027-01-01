import { expect, test } from '@playwright/test';

// Saved settings on the previous default writer are offered Vesper Quill once (#475).
const models = (page) =>
  page
    .getByRole('navigation', { name: 'Application', exact: true })
    .getByRole('button', { name: 'Models', exact: true });
const notice = (page) => page.getByRole('group', { name: /recommended writer/ });
const writer = (page) => page.locator('#models-cleanup-model');

test('new settings use Vesper Quill and show no suggestion', async ({ page }) => {
  await page.goto('/tests/interaction-preview.html');
  await models(page).click();
  await expect(writer(page)).toContainText('Vesper Quill');
  await expect(notice(page)).toHaveCount(0);
});

test('Not now is remembered', async ({ page }) => {
  await page.goto('/tests/interaction-preview.html?writer=qwen');
  await models(page).click();
  await expect(writer(page)).toContainText('Qwen');
  await notice(page).getByRole('button', { name: 'Not now' }).click();
  await expect(notice(page)).toHaveCount(0);
  await expect(page.locator('.save-status')).toContainText(/Saved \d/, { timeout: 10_000 });
  await expect(writer(page)).toContainText('Qwen');
  const saved = await page.evaluate(() => window.__TAURI_INTERNALS__.invoke('get_settings', {}));
  expect(saved.dismissedWriterSuggestion).toBe('rahulsharmavishwakarma/vesper-quill-0.8b');
});

test('an already downloaded Quill switches at once', async ({ page }) => {
  await page.goto('/tests/interaction-preview.html?writer=qwen');
  await models(page).click();
  await notice(page)
    .getByRole('button', { name: /Switch to Vesper Quill/ })
    .click();
  await expect(writer(page)).toContainText('Vesper Quill');
  await expect(notice(page)).toHaveCount(0);
  await expect(page.locator('.save-status')).toContainText(/Saved \d/, { timeout: 10_000 });
});

test('Download and switch keeps Qwen until the download finishes', async ({ page }) => {
  await page.goto('/tests/interaction-preview.html?writer=qwen&quill=missing');
  await models(page).click();
  await expect(notice(page)).toContainText('The download is');
  await notice(page).getByRole('button', { name: 'Download and switch' }).click();
  await expect(notice(page).getByRole('button', { name: 'Downloading…' })).toBeDisabled();
  await expect(writer(page)).toContainText('Qwen');
  await page.waitForFunction(() => typeof window.previewFinishDownload === 'function');
  await page.evaluate(() => window.previewFinishDownload());
  await expect(writer(page)).toContainText('Vesper Quill');
  await expect(notice(page)).toHaveCount(0);
  await expect(page.getByRole('alert')).toHaveCount(0);
});
