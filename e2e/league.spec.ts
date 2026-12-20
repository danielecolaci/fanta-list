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
    ['Asta', /\/asta\/modello$/, 'Modello punti attesi'],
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
      '/asta/modello',
      '/asta/avversari',
      '/asta/piano',
      '/asta/scheda',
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

test('il modello dei punti attesi filtra, ordina e spiega ogni giocatore', async ({ page }) => {
  await page.goto('/asta/modello');
  const table = page.getByRole('table', { name: /Punti attesi dei giocatori/ });
  await expect(table.getByRole('row').nth(1)).toBeVisible();
  // Goalkeepers are out of the model.
  await expect(page.getByRole('combobox', { name: 'Ruolo' }).locator('option')).toHaveText([
    'Tutti',
    'Difensori',
    'Centrocampisti',
    'Attaccanti',
  ]);

  await page.getByRole('combobox', { name: 'Proprietario' }).selectOption('noi');
  await expect(page).toHaveURL(/chi=noi/);
  await expect(table.getByRole('rowheader', { name: /Zaccagni/ })).toBeVisible();
  await expect(table.getByRole('rowheader', { name: /Noslin/ })).toHaveCount(0);
  // Colombo is out for the season: no expected votes.
  const colombo = table
    .getByRole('row')
    .filter({ has: page.getByRole('rowheader', { name: /Colombo Genoa/ }) });
  await expect(colombo.getByText('Fuori stagione')).toBeVisible();
  await expect(colombo.getByRole('cell', { name: '0%' })).toBeVisible();

  await page.getByRole('combobox', { name: 'Proprietario' }).selectOption('liberi');
  await page.getByRole('searchbox', { name: 'Cerca' }).fill('noslin');
  await expect(page).toHaveURL(/q=noslin/);
  const noslin = table
    .getByRole('row')
    .filter({ has: page.getByRole('rowheader', { name: /Noslin/ }) });
  await noslin.getByRole('button', { name: 'Apri dettaglio di Noslin' }).click();
  await expect(
    page.getByRole('table', { name: 'Previsione per giornata di Noslin' }),
  ).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Fantavoto atteso quando gioca' })).toBeVisible();

  // The settings change the projection and survive a reload.
  await page.getByRole('combobox', { name: "Data dell'asta" }).selectOption('2027-02-28');
  await expect(page.getByText(/giornate di lega dalla 23ª alla 35ª/)).toBeVisible();
  await page.reload();
  await expect(page.getByRole('combobox', { name: "Data dell'asta" })).toHaveValue('2027-02-28');
});

test('la previsione degli avversari mostra svincoli, acquisti e prezzi', async ({ page }) => {
  await page.goto('/asta/modello?data=2027-02-14');
  await page
    .getByRole('navigation', { name: "Pagine dell'asta" })
    .getByRole('link', { name: 'Avversari' })
    .click();
  await expect(page).toHaveURL(/\/asta\/avversari\?data=2027-02-14/);
  await expect(page.getByRole('heading', { level: 1, name: 'Previsione avversari' })).toBeVisible();
  await expect(page.getByRole('combobox', { name: "Data dell'asta" })).toHaveValue('2027-02-14');

  // Ten teams, ours last.
  const cards = page.getByRole('article');
  await expect(cards).toHaveCount(10);
  await expect(cards.last().getByRole('heading', { name: 'BEERMINGHAM' })).toBeVisible();
  // Colombo is out for the season: Beermingham almost surely releases him.
  await expect(
    page.getByRole('region', { name: 'Probabili svincoli di BEERMINGHAM' }).getByText('Colombo'),
  ).toBeVisible();

  const prices = page.getByRole('table', { name: /Prezzi previsti/ });
  await expect(prices.getByRole('rowheader', { name: /Noslin/ })).toBeVisible();

  // The refund rule is a scenario: no refund means fewer credits.
  await expect(page.getByText(/regola del rimborso non è ancora nota/)).toBeVisible();
  await page.getByRole('combobox', { name: 'Rimborso agli svincoli' }).selectOption('nessuno');
  await expect(page).toHaveURL(/rimborso=nessuno/);
  await expect(
    page
      .getByRole('region', { name: 'Probabili svincoli di Fc Better Call Frank' })
      .getByText('Nessuno probabile.'),
  ).toBeVisible();
});

test('il piano propone svincoli e obiettivi e dipende dal rimborso', async ({ page }) => {
  await page.goto('/asta/piano');
  await expect(page.getByRole('heading', { level: 1, name: 'Il nostro piano' })).toBeVisible();
  const targets = page.getByRole('table', { name: /Giocatori da comprare/ });
  await expect(targets.getByRole('row').nth(1)).toBeVisible();
  await expect(page.getByText(/Il rimborso non è ancora noto/)).toBeVisible();

  await page.getByRole('combobox', { name: 'Rimborso agli svincoli' }).selectOption('nessuno');
  await expect(page).toHaveURL(/rimborso=nessuno/);
  await expect(targets.getByRole('row').nth(1)).toBeVisible();
});

test('la scheda live ricalcola il piano a ogni acquisto e lo ricorda', async ({ page }) => {
  await page.goto('/asta/scheda');
  await page.evaluate(() => localStorage.removeItem('fantalist-asta-live-v1'));
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Scheda live' })).toBeVisible();
  const left = page.getByText('Crediti rimasti').locator('xpath=..').locator('dd').first();
  const before = Number(await left.textContent());

  await page.getByRole('searchbox', { name: 'Cerca un giocatore' }).fill('noslin');
  await page
    .getByRole('button', { name: /Noslin/ })
    .first()
    .click();
  await expect(page.getByTestId('live-advice')).toBeVisible();
  await page.getByRole('spinbutton', { name: 'Prezzo pagato' }).fill('10');
  await page.getByRole('button', { name: 'Preso da noi' }).click();
  await expect(left).toHaveText(String(before - 10));
  await expect(page.getByText(/Noslin a 10/)).toBeVisible();

  await page.reload();
  await expect(page.getByText(/Noslin a 10/)).toBeVisible();
  await page.getByRole('button', { name: 'Annulla acquisto di Noslin' }).click();
  await expect(left).toHaveText(String(before));
});
