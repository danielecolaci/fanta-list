import AxeBuilder from '@axe-core/playwright';
import { expect, Page, test } from '@playwright/test';

async function nav(page: Page) {
  // Desktop shows the top bar, mobile the bottom tab bar: both are "Sezioni".
  return page.getByRole('navigation', { name: 'Sezioni' }).filter({ visible: true });
}

test('la home mostra Beermingham, la prossima partita e la classifica', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'BEERMINGHAM', level: 2 })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Prossima partita' })).toBeVisible();
  await expect(page.getByText('13ª giornata · 16ª Serie A')).toBeVisible();
  await expect(page.getByRole('link', { name: /Home/ }).filter({ visible: true })).toHaveAttribute(
    'aria-current',
    'page',
  );
});

test('la navigazione porta a tutte le sezioni', async ({ page }) => {
  await page.goto('/');
  const sections: [string, RegExp, string][] = [
    ['Listone', /\/listone$/, 'Listone calciatori'],
    ['Squadre', /\/squadre$/, 'Squadre e rose'],
    ['Calendario', /\/calendario$/, 'Calendario'],
    ['Classifica', /\/classifica$/, 'Classifica'],
  ];
  for (const [label, url, heading] of sections) {
    const link = (await nav(page)).getByRole('link', { name: label });
    await link.click();
    await expect(page).toHaveURL(url);
    await expect(link).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
  }
});

test('dalla lista squadre si apre la rosa e si cambia scheda', async ({ page }) => {
  await page.goto('/squadre');
  await page
    .getByRole('link', { name: /Peggy team/ })
    .first()
    .click();
  await expect(page).toHaveURL(/\/squadre\/peggy-team$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Peggy team' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Rosa' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#panel-rosa tbody tr')).toHaveCount(28);
  await page.getByRole('tab', { name: 'Calendario e risultati' }).click();
  await expect(page).toHaveURL(/tab=calendario/);
  await expect(page.locator('#panel-calendario li')).toHaveCount(35);
  await page.getByLabel('Cambia squadra').selectOption('beermingham');
  await expect(page).toHaveURL(/\/squadre\/beermingham\?tab=calendario$/);
  await expect(page.getByLabel('Cambia squadra')).toHaveValue('beermingham');
});

test('rosa esportabile in CSV', async ({ page }) => {
  await page.goto('/squadre/beermingham');
  await page.getByRole('button', { name: 'Esporta rosa' }).click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('menuitem', { name: /Excel/ }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('rosa-beermingham.csv');
});

test('calendario filtrabile per squadra e stato', async ({ page }) => {
  await page.goto('/calendario');
  await expect(page.locator('section[id^="giornata-"]')).toHaveCount(35);
  await page.getByLabel('Squadra', { exact: true }).selectOption('beermingham');
  await page.getByText('Giocate', { exact: true }).click();
  await expect(page).toHaveURL(/squadra=beermingham/);
  await expect(page).toHaveURL(/stato=giocate/);
  await expect(page.locator('section[id^="giornata-"]')).toHaveCount(12);
  await expect(page.locator('app-match-row')).toHaveCount(12);
});

test('classifica con Beermingham nona e storico per giornata', async ({ page }) => {
  await page.goto('/classifica');
  const rows = page.locator('tbody tr');
  await expect(rows).toHaveCount(10);
  await expect(rows.nth(0)).toContainText('I Ragazzi Occhi Cielo');
  await expect(rows.nth(8)).toContainText('BEERMINGHAM');
  await page.getByLabel('Classifica dopo la giornata').selectOption('1');
  await expect(page).toHaveURL(/giornata=1/);
  await expect(page.getByText('Dopo la 1ª giornata.', { exact: false })).toBeVisible();
});

for (const width of [390, 1280]) {
  test(`pagine della lega senza violazioni WCAG AA a ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const paths = [
      '/',
      '/squadre',
      '/squadre/beermingham',
      '/squadre/beermingham?tab=calendario',
      '/calendario',
      '/classifica',
    ];
    for (const path of paths) {
      await page.goto(path);
      await expect(page.locator('app-league-status [role="status"]')).toHaveCount(0);
      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
        .analyze();
      expect(results.violations.map((violation) => `${path} ${violation.id}`)).toEqual([]);
    }
  });
}
