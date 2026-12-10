import { expect, test } from '@playwright/test';

const section = (page, name) =>
  page
    .getByRole('navigation', { name: 'Settings sections' })
    .getByRole('button', { name, exact: true });
async function openSettings(page, path = '/tests/interaction-preview.html') {
  await page.goto(path);
  await page
    .getByRole('navigation', { name: 'Application', exact: true })
    .getByRole('button', { name: 'Settings', exact: true })
    .click();
}

test('Settings sections autosave application and vocabulary drafts', async ({ page }) => {
  await openSettings(page);
  await expect(section(page, 'Dictation')).toHaveAttribute('aria-current', 'page');
  await section(page, 'Privacy').click();
  const pill = page.locator('.save-status');
  const saves = (command) =>
    page.evaluate(
      (name) => window.previewCommands.filter((entry) => entry === name).length,
      command,
    );
  await expect(pill).toHaveCount(0);
  const saved = await page.locator('#collect-training').isChecked();
  await page.locator('#collect-training').setChecked(!saved);
  await expect(pill).toHaveAttribute('data-state', 'saving');
  await expect(pill).toContainText(/Saved \d/, { timeout: 10_000 });
  await expect.poll(() => saves('save_settings'), { timeout: 10_000 }).toBeGreaterThan(0);
  await expect(pill).toHaveCount(0, { timeout: 10_000 });
  await section(page, 'Projects').click();
  await page.locator('#personal-project').fill('Synthetic writing project');
  await expect.poll(() => saves('save_personalization'), { timeout: 10_000 }).toBeGreaterThan(0);
  await expect(pill).toContainText(/Saved \d/, { timeout: 10_000 });
  await expect(pill).toHaveCount(0, { timeout: 10_000 });
  await section(page, 'Dictation').click();
  await expect(page.locator('#hold-shortcut')).toBeVisible();
  await section(page, 'Privacy').click();
  await expect(page.locator('#collect-training')).toBeChecked({ checked: !saved });
  await section(page, 'Projects').click();
  await expect(page.locator('#personal-project')).toHaveValue('Synthetic writing project');
  await expect(page.locator('.preferences-footer')).toBeHidden();
  await section(page, 'Appearance').click();
  await page.locator('#floating-bar').uncheck();
  await expect.poll(() => saves('save_settings'), { timeout: 10_000 }).toBeGreaterThan(1);
  await section(page, 'Dictation').click();
  await section(page, 'Appearance').click();
  await expect(page.locator('#floating-bar')).not.toBeChecked();
  await section(page, 'About').click();
  await expect(page.locator('.about-inline .version')).toContainText('0.1.0');
  await expect(page.locator('.about-inline .pill')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Copy app info' })).toHaveCount(0);
});

test('Models view offers no Model folder override', async ({ page }) => {
  await openSettings(page);
  await page
    .getByRole('navigation', { name: 'Application', exact: true })
    .getByRole('button', { name: 'Models', exact: true })
    .click();
  await expect(page.getByRole('heading', { name: 'Device and storage' })).toBeVisible();
  await expect(page.getByLabel('Model folder')).toHaveCount(0);
  await expect(page.locator('#model-directory')).toHaveCount(0);
});

test('Model switches preserve an incompatible transcription language for repair', async ({
  page,
}) => {
  const app = page.getByRole('navigation', { name: 'Application', exact: true });
  await openSettings(page);
  await app.getByRole('button', { name: 'Models', exact: true }).click();
  await page.getByRole('combobox', { name: 'Speech model' }).click();
  await page.getByRole('option', { name: /Parakeet TDT 0.6B v3/ }).click();
  await app.getByRole('button', { name: 'Settings', exact: true }).click();
  await section(page, 'Dictation').click();
  await page.getByRole('combobox', { name: 'Transcription language' }).click();
  await page.getByRole('option', { name: /Detect automatically/ }).click();
  await app.getByRole('button', { name: 'Models', exact: true }).click();
  await page.getByRole('combobox', { name: 'Speech model' }).click();
  await page.getByRole('option', { name: /Cohere Transcribe/ }).click();
  await app.getByRole('button', { name: 'Settings', exact: true }).click();
  await section(page, 'Dictation').click();
  // Changing models does not silently change the language (docs/user-guide.md):
  // the stranded selection stays put, marked invalid, with repair guidance.
  const language = page.getByRole('combobox', { name: 'Transcription language' });
  await expect(language).toContainText('auto');
  await expect(language).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('#settings-language-error')).toContainText(
    'Cohere Transcribe and the selected processing device support these languages:',
  );
  await expect(page.locator('#settings-language-error')).toContainText('English');
  await expect(page.getByText('Fix these settings before they can save')).toBeVisible();
});

test('App sidebar collapses to an icon rail on Settings only', async ({ page }) => {
  await openSettings(page);
  await expect(page.locator('.app-shell')).toHaveClass(/settings-rail/);
  await expect(page.locator('.brand svg')).toHaveAttribute('viewBox', '0 0 80 60');
  await expect(page.locator('.brand .ember-word')).toHaveCount(0);
  const nav = page.getByRole('navigation', { name: 'Application', exact: true });
  await expect(nav.getByRole('button', { name: 'Dictate', exact: true })).toHaveAttribute(
    'title',
    'Dictate',
  );
  await nav.getByRole('button', { name: 'Dictate', exact: true }).click();
  await expect(page.locator('.app-shell')).not.toHaveClass(/settings-rail/);
});

test('Appearance persists, follows system changes and recovers from unavailable storage', async ({
  page,
}) => {
  await openSettings(page, '/');
  await section(page, 'Appearance').click();
  await page.getByRole('button', { name: 'Light', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page
    .getByRole('navigation', { name: 'Application', exact: true })
    .getByRole('button', { name: 'Settings', exact: true })
    .click();
  await section(page, 'Appearance').click();
  await page.getByRole('button', { name: 'System', exact: true }).click();
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('.appearance-motion')).toContainText('On · follows system');
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'vesper-appearance-v1') throw new Error('Synthetic storage denial');
      return original.call(this, key, value);
    };
  });
  await page.getByRole('button', { name: 'Dark', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Could not save appearance');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.getByRole('button', { name: 'System', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});

test('All Settings sections fit narrow and desktop layouts in both themes', async ({ page }) => {
  await openSettings(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const theme of ['Light', 'Dark']) {
    await section(page, 'Appearance').click();
    await page.getByRole('button', { name: theme, exact: true }).click();
    for (const width of [320, 360, 375, 414, 768, 1280]) {
      await page.setViewportSize({ width, height: width === 360 ? 480 : 900 });
      for (const name of [
        'Dictation',
        'Writing',
        'Vocabulary',
        'Projects',
        'Appearance',
        'Privacy',
        'About',
      ]) {
        await section(page, name).click();
        await expect(section(page, name)).toHaveAttribute('aria-current', 'page');
        const layout = await page.evaluate(() => ({
          overflow: document.documentElement.scrollWidth > innerWidth,
          clipped: [
            ...document.querySelectorAll(
              '.settings-content button, .settings-content input, .settings-content textarea, .settings-nav button',
            ),
          ]
            .filter((e) => e.checkVisibility())
            .filter((e) => {
              const r = e.getBoundingClientRect();
              return r.left < -1 || r.right > innerWidth + 1;
            })
            .map((e) => e.id || e.textContent.trim()),
          underline: getComputedStyle(
            document.querySelector('.settings-nav [aria-current="page"]'),
            '::after',
          ).content,
        }));
        expect(layout, `${theme} ${name} at ${width}`).toEqual({
          overflow: false,
          clipped: [],
          underline: 'none',
        });
      }
    }
  }
});

test('Denied paste access explains the restart requirement', async ({ page }) => {
  await openSettings(page);
  await section(page, 'Dictation').click();
  await page.getByRole('combobox', { name: 'After shortcut dictation' }).click();
  await page.getByRole('option', { name: 'Paste into the original text field' }).click();
  const state = page.locator('.permission-state');
  await expect(state).toContainText('Allow access to paste');
  await expect(state.locator('.status-radio')).toHaveAttribute('data-state', 'denied');
  await expect(state.locator('.status-radio').locator('[data-icon="warning"]')).toBeVisible();
  await expect(state).toContainText('quit and reopen Vesper');
  await expect(
    state.getByRole('button', { name: 'Allow access' }).locator('[data-icon="check"]'),
  ).toBeVisible();
  await expect(
    state.getByRole('button', { name: 'Check access' }).locator('[data-icon="refresh"]'),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Check access' }).click();
  await expect(state).toContainText('quit and reopen Vesper');
  await expect
    .poll(() =>
      page.evaluate(
        () => window.previewCommands.filter((entry) => entry === 'dictation_permissions').length,
      ),
    )
    .toBeGreaterThan(0);
});

test('Persisted paste mode explains the restart requirement after a quiet check', async ({
  page,
}) => {
  await openSettings(page, '/tests/interaction-preview.html?paste=1');
  await section(page, 'Dictation').click();
  const state = page.locator('.permission-state');
  await expect(state).toContainText('Allow access to paste');
  await expect(state.locator('.status-radio')).toHaveAttribute('data-state', 'denied');
  // No Allow access click: the mount-time quiet check alone must surface the guidance.
  await expect(state).toContainText('quit and reopen Vesper');
});

test('Granted paste access shows the Ember ready status', async ({ page }) => {
  await openSettings(page);
  await section(page, 'Dictation').click();
  await page.getByRole('combobox', { name: 'After shortcut dictation' }).click();
  await page.getByRole('option', { name: 'Paste into the original text field' }).click();
  const state = page.locator('.permission-state');
  await expect(state).toContainText('Allow access to paste');
  await expect(state.locator('.status-radio')).toHaveAttribute('data-state', 'denied');
  await page.evaluate(() => {
    window.previewPermissions = {
      supported: true,
      accessibility: true,
      eventPosting: true,
      clipboard: true,
    };
  });
  await state.getByRole('button', { name: 'Check access' }).click();
  await expect(state).toContainText('Ready to paste');
  await expect(state.locator('.status-radio')).toHaveAttribute('data-state', 'ready');
  await expect(state.locator('.status-radio').locator('[data-icon="check"]')).toBeVisible();
  await expect(state).not.toContainText('quit and reopen Vesper');
  await expect(state.getByRole('button', { name: 'Allow access' })).toHaveCount(0);
  await expect(state.getByRole('button', { name: 'Check access' })).toHaveCount(0);
});

test('Allow access opens System Settings and notices the grant by itself', async ({ page }) => {
  await openSettings(page);
  await section(page, 'Dictation').click();
  await page.getByRole('combobox', { name: 'After shortcut dictation' }).click();
  await page.getByRole('option', { name: 'Paste into the original text field' }).click();
  const state = page.locator('.permission-state');
  const allow = state.getByRole('button', { name: 'Allow access' });
  const check = state.getByRole('button', { name: 'Check access' });
  await expect(allow).toBeEnabled();
  await allow.click();
  // The pressed button is the one that shows the work; the other stays still.
  await expect(allow.locator('.spinning')).toBeVisible();
  await expect(check.locator('.spinning')).toHaveCount(0);
  await expect(state).toContainText('Waiting for access…');
  await expect(state.getByRole('button', { name: 'Open again' })).toBeEnabled();
  expect(
    await page.evaluate(
      () => window.previewCommands.filter((entry) => entry === 'open_privacy_settings').length,
    ),
  ).toBe(1);
  await page.evaluate(() => {
    window.previewPermissions = {
      supported: true,
      accessibility: true,
      eventPosting: true,
      clipboard: true,
    };
  });
  // No second click: the row follows the switch in System Settings.
  await expect(state).toContainText('Ready to paste');
  await expect(state.locator('.status-radio')).toHaveAttribute('data-state', 'ready');
});

test('Allow access does not claim to wait when only clipboard access is missing', async ({
  page,
}) => {
  await openSettings(page);
  await section(page, 'Dictation').click();
  await page.getByRole('combobox', { name: 'After shortcut dictation' }).click();
  await page.getByRole('option', { name: 'Paste into the original text field' }).click();
  await page.evaluate(() => {
    window.previewPermissions = {
      supported: true,
      accessibility: true,
      eventPosting: true,
      clipboard: false,
    };
  });
  const state = page.locator('.permission-state');
  const allow = state.getByRole('button', { name: 'Allow access' });
  await allow.click();
  await expect(allow.locator('.spinning')).toBeVisible();
  await expect(allow.locator('.spinning')).toHaveCount(0);
  // The Accessibility pane has nothing to switch on here, so it stays shut.
  await expect(state).toContainText('Allow clipboard access');
  await expect(state).not.toContainText('Waiting for access…');
  await expect(state.getByRole('button', { name: 'Open again' })).toHaveCount(0);
  expect(
    await page.evaluate(
      () => window.previewCommands.filter((entry) => entry === 'open_privacy_settings').length,
    ),
  ).toBe(0);
});

test('Check access keeps its spinner on screen long enough to see', async ({ page }) => {
  await openSettings(page);
  await section(page, 'Dictation').click();
  await page.getByRole('combobox', { name: 'After shortcut dictation' }).click();
  await page.getByRole('option', { name: 'Paste into the original text field' }).click();
  const state = page.locator('.permission-state');
  const check = state.getByRole('button', { name: 'Check access' });
  await expect(check).toBeEnabled();
  const started = Date.now();
  await check.click();
  const busy = state.getByRole('button', { name: 'Checking…' });
  await expect(busy.locator('.spinning')).toBeVisible();
  await expect(
    state.getByRole('button', { name: 'Allow access' }).locator('.spinning'),
  ).toHaveCount(0);
  await expect(check).toBeEnabled();
  expect(Date.now() - started).toBeGreaterThanOrEqual(450);
});

test('About update preferences persist, gate install and skip the automatic check when off', async ({
  page,
}) => {
  await page.addInitScript(() => {
    window.isTauri = true;
    window.updaterChecks = 0;
    let real;
    const internals = {};
    Object.defineProperty(internals, 'invoke', {
      configurable: true,
      get: () => async (command, args, options) => {
        if (command === 'plugin:updater|check') {
          window.updaterChecks += 1;
          return null;
        }
        return real(command, args, options);
      },
      set: (fn) => {
        real = fn;
      },
    });
    Object.defineProperty(window, '__TAURI_INTERNALS__', {
      configurable: true,
      get: () => internals,
      set: (value) => {
        if (value?.invoke) real = value.invoke;
        Object.assign(internals, { ...value, invoke: undefined });
      },
    });
  });
  const openAbout = async () => {
    await openSettings(page);
    await section(page, 'About').click();
  };
  const check = () => page.locator('#inline-about-auto-check');
  const install = () => page.locator('#inline-about-auto-install');
  await openAbout();
  await expect(check()).toBeChecked();
  await expect(install()).not.toBeChecked();
  await expect(page.locator('.about-inline .pill .lab.rest')).toHaveText('Up to date');
  await expect.poll(() => page.evaluate(() => window.updaterChecks)).toBeGreaterThan(0);

  await page.locator('label[for="inline-about-auto-install"]').click();
  await expect(install()).toBeChecked();
  await page.locator('label[for="inline-about-auto-check"]').click();
  await expect(check()).not.toBeChecked();
  await expect(install()).not.toBeChecked();
  await expect(install()).toBeDisabled();

  await openAbout();
  await expect(check()).not.toBeChecked();
  await expect(page.locator('.about-inline .pill .lab.rest')).toHaveText('Check for updates');
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => window.updaterChecks)).toBe(0);
  await page.locator('.about-inline .pill').click();
  await expect(page.locator('.about-inline .pill .lab.rest')).toHaveText('Up to date');
  expect(await page.evaluate(() => window.updaterChecks)).toBe(1);
});

test("About shows What's new under the Install button in a fixed scrolling panel", async ({
  page,
}) => {
  await page.addInitScript(() => {
    window.isTauri = true;
    let real;
    const internals = {};
    const notes = [
      '### Added',
      '',
      '- Self-improving dictation that works with every',
      '  speech model.',
      '- Rule-based formatting for English.',
      '- History shows time saved.',
      '',
      '### Fixed',
      '',
      '- A profile saved by a newer version still loads.',
      '- Long errors fit the capture panel.',
      ...Array.from({ length: 16 }, (_, index) => `- Further fix number ${index + 1}.`),
    ].join('\n');
    Object.defineProperty(internals, 'invoke', {
      configurable: true,
      get: () => async (command, args, options) => {
        if (command === 'plugin:updater|check') {
          return {
            rid: 1,
            currentVersion: '0.1.0',
            version: '0.1.2-rc.2',
            date: '2026-10-29T00:00:00Z',
            body: notes,
            rawJson: {},
          };
        }
        return real(command, args, options);
      },
      set: (fn) => {
        real = fn;
      },
    });
    Object.defineProperty(window, '__TAURI_INTERNALS__', {
      configurable: true,
      get: () => internals,
      set: (value) => {
        if (value?.invoke) real = value.invoke;
        Object.assign(internals, { ...value, invoke: undefined });
      },
    });
  });
  await openSettings(page);
  await section(page, 'About').click();
  const notes = page.locator('.about-inline .whats-new');
  await expect(page.locator('.about-inline .pill .lab.rest')).toHaveText('Install 0.1.2-rc.2');
  await expect(notes.getByRole('heading', { name: 'What’s new in 0.1.2-rc.2' })).toBeVisible();
  await expect(notes.locator('li')).toHaveCount(21);
  await expect(notes.locator('li').first()).toHaveText(
    'Self-improving dictation that works with every speech model.',
  );
  await expect(notes).not.toContainText('###');
  // Between the update row and the switches, not after them.
  const top = await page.locator('.about-inline .top').boundingBox();
  const box = await notes.boundingBox();
  const switches = await page.locator('.about-inline .switches').boundingBox();
  expect(box.y).toBeGreaterThan(top.y + top.height - 1);
  expect(box.y + box.height).toBeLessThanOrEqual(switches.y + 1);
  // Long notes scroll inside a panel of fixed height; the keyboard can scroll it.
  const panel = notes.getByRole('region', { name: 'What’s new in 0.1.2-rc.2' });
  expect((await panel.boundingBox()).height).toBeLessThanOrEqual(301);
  expect(await panel.evaluate((node) => node.scrollHeight > node.clientHeight)).toBe(true);
  await panel.focus();
  await page.keyboard.press('End');
  await expect.poll(() => panel.evaluate((node) => node.scrollTop)).toBeGreaterThan(0);
  await expect(notes.getByRole('button')).toHaveCount(0);
});

test('Saving shows only in the status pill and never moves the options', async ({ page }) => {
  await openSettings(page);
  const pill = page.locator('.save-status');
  // Visible text only: hidden views also live in the main area.
  const inlineSaving = page
    .locator('.studio-main')
    .getByText(/Saving/)
    .filter({ visible: true });
  const box = async (selector) => (await page.locator(selector).boundingBox())?.y;
  // Application settings. Scroll first: a click scrolls its target into view.
  await section(page, 'Privacy').click();
  await page.locator('#collect-training').scrollIntoViewIfNeeded();
  // Entrance animations slide content by a few pixels; measure once they end.
  const settled = () =>
    expect
      .poll(() =>
        page.evaluate(
          () =>
            document
              .getAnimations()
              .filter(
                (a) =>
                  a.playState === 'running' &&
                  a.effect?.getComputedTiming().iterations !== Infinity,
              ).length,
        ),
      )
      .toBe(0);
  await settled();
  const below = await box('#collect-training');
  await page.locator('#collect-training').click();
  await expect(pill).toHaveAttribute('data-state', 'saving');
  await expect(inlineSaving).toHaveCount(0);
  expect(await box('#collect-training')).toBe(below);
  await expect(pill).toHaveCount(0, { timeout: 10_000 });
  // Writing preferences autosave through the same pill.
  await section(page, 'Writing').click();
  await page.locator('#personal-fillers').scrollIntoViewIfNeeded();
  await settled();
  const format = await box('#personal-format');
  await page.locator('#personal-fillers').click();
  await expect(inlineSaving).toHaveCount(0);
  await expect(page.locator('.preferences-footer')).toBeHidden();
  expect(await box('#personal-format')).toBe(format);
});

test('Autosave keeps controls enabled, keeps edits made during a save and adds no nav dot', async ({
  page,
}) => {
  await openSettings(page);
  await section(page, 'Writing').click();
  // Both on the Writing tab.
  const corrections = page.locator('#personal-fillers');
  const format = page.locator('#personal-format');
  const saves = () =>
    page.evaluate(() => window.previewCommands.filter((c) => c === 'save_personalization').length);
  const before = await corrections.isChecked();
  const count = await saves();
  await corrections.click();
  // The preview holds each save for 450 ms; act while one is running.
  await expect.poll(saves, { timeout: 5_000, intervals: [20] }).toBeGreaterThan(count);
  expect(await corrections.isEnabled()).toBe(true);
  expect(await format.isEnabled()).toBe(true);
  await expect(page.locator('.draft-dot')).toHaveCount(0);
  await format.click({ timeout: 300 });
  await expect(page.locator('.save-status')).toContainText(/Saved \d/, { timeout: 10_000 });
  await expect(corrections).toBeChecked({ checked: !before });
  await expect(format).toBeChecked({ checked: false });
  await expect.poll(saves).toBeGreaterThan(count + 1);
});

test('The save pill keeps its words in the icon rail and in a narrow window', async ({ page }) => {
  for (const [width, height] of [
    [1280, 900],
    [360, 600],
  ]) {
    await page.setViewportSize({ width, height });
    await openSettings(page);
    await section(page, 'Privacy').click();
    await page.locator('#collect-training').click();
    const pill = page.locator('.save-status');
    await expect(pill).toHaveAttribute('data-state', 'saving');
    await expect(pill.getByText('Saving…')).toBeVisible();
    await expect(pill).toHaveAttribute('data-state', 'saved', { timeout: 10_000 });
    await expect(pill.getByText('Saved')).toBeVisible();
    // The live text keeps the full time, with seconds, in both layouts.
    await expect(pill).toContainText(/Saved \d{1,2}:\d{2}:\d{2}/);
    const box = await pill.boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    expect(box.y + box.height).toBeLessThanOrEqual(height);
    if (width > 700) {
      // Inside the 76 px rail: tick over "Saved" over a short clock time.
      expect(box.x + box.width).toBeLessThanOrEqual(76);
      await expect(pill.locator('.save-time-short')).toBeVisible();
      await expect(pill.locator('.save-time-short')).toHaveText(/^\d{1,2}:\d{2}/);
    } else {
      await expect(pill.locator('.save-time')).toBeVisible();
    }
  }
});

test('Settings row actions and the writing link keep 44 px pointer targets', async ({ page }) => {
  for (const [width, height] of [
    [1280, 900],
    [360, 640],
  ]) {
    await page.setViewportSize({ width, height });
    await openSettings(page);
    const tall = async (locator, label) => {
      await locator.scrollIntoViewIfNeeded();
      const box = await locator.boundingBox();
      expect(box.height, `${label} at ${width}`).toBeGreaterThanOrEqual(44);
    };
    await section(page, 'Projects').click();
    for (const name of ['Rename', 'Merge…']) {
      await tall(
        page.locator('.workspace').first().getByRole('button', { name, exact: true }),
        name,
      );
    }
    await tall(page.locator('.workspace').first().locator('.danger'), 'Remove…');
    await section(page, 'Vocabulary').click();
    await tall(page.getByRole('button', { name: 'Forget automatic learning' }), 'Forget');
    await section(page, 'Privacy').click();
    await tall(page.getByRole('button', { name: 'Restore defaults' }), 'Restore defaults');
    // The inline link keeps its line; its pointer target reaches 44 px.
    await page
      .getByRole('navigation', { name: 'Application', exact: true })
      .getByRole('button', { name: 'Models', exact: true })
      .click();
    const link = page.getByRole('button', { name: 'Adjust writing preferences' });
    await link.scrollIntoViewIfNeeded();
    const box = await link.boundingBox();
    const centre = box.x + box.width / 2;
    const middle = box.y + box.height / 2;
    for (const y of [middle - 21, middle + 21]) {
      expect(
        await page.evaluate(
          ([x, y]) => document.elementFromPoint(x, y)?.closest('button')?.textContent?.trim(),
          [centre, y],
        ),
        `writing link target at ${width}`,
      ).toBe('Adjust writing preferences');
    }
  }
});

// #377: Settings section tabs follow docs/ui-design.md: the selected section
// sits on a tonal fill with no underline, hover shows a wash, and every tab
// is at least 44 px tall in the desktop row and the narrow wrapping rows.
test('Settings tabs use a tonal selection and 44 px targets at every width', async ({ page }) => {
  await openSettings(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const theme of ['Light', 'Dark']) {
    await section(page, 'Appearance').click();
    await page.getByRole('button', { name: theme, exact: true }).click();
    for (const width of [360, 414, 700, 1280]) {
      await page.setViewportSize({ width, height: width === 360 ? 480 : 900 });
      await section(page, 'Privacy').click();
      // The backing settles a frame after the click, so poll the reading.
      const readTabs = () =>
        page.evaluate(() => {
          const tint = (() => {
            const el = document.createElement('span');
            el.style.backgroundColor = 'var(--color-tint)';
            document.body.append(el);
            const value = getComputedStyle(el).backgroundColor;
            el.remove();
            return value;
          })();
          const buttons = [...document.querySelectorAll('.settings-nav button')];
          const nav = document.querySelector('.settings-nav');
          const current = nav.querySelector('[aria-current="page"]');
          const style = getComputedStyle(current);
          // The tint is the shared backing that glides between tabs: it must sit
          // exactly under the selected tab.
          const backing = getComputedStyle(nav, '::before');
          const matrix = new DOMMatrix(backing.transform);
          const under =
            Math.abs(matrix.e - current.offsetLeft) < 1 &&
            Math.abs(matrix.f - current.offsetTop) < 1 &&
            Math.abs(parseFloat(backing.width) - current.offsetWidth) < 1 &&
            Math.abs(parseFloat(backing.height) - current.offsetHeight) < 1;
          return {
            shortest:
              Math.min(...buttons.map((b) => Math.round(b.getBoundingClientRect().height))) >= 44,
            tonal: backing.backgroundColor === tint && backing.opacity === '1' && under,
            underline:
              style.borderBottomStyle !== 'none' && parseFloat(style.borderBottomWidth) > 0,
          };
        });
      await expect.poll(readTabs, { message: `${theme} at ${width}` }).toEqual({
        shortest: true,
        tonal: true,
        underline: false,
      });
    }
    const other = section(page, 'About');
    const before = await other.evaluate((el) => getComputedStyle(el).backgroundColor);
    await other.hover();
    await expect
      .poll(() => other.evaluate((el) => getComputedStyle(el).backgroundColor))
      .not.toBe(before);
    await page.mouse.move(0, 0);
  }
});
