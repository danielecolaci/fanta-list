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
  await expect(page.getByText('14ª giornata · 17ª Serie A')).toBeVisible();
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
    ['Asta', /\/asta\/modello$/, 'Giocatori e punti attesi'],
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
  await expect(page.locator('section[id^="giornata-"]')).toHaveCount(13);
  await expect(page.locator('app-match-row')).toHaveCount(13);
});

test('classifica con Beermingham ottava e storico per giornata', async ({ page }) => {
  await page.goto('/classifica');
  const rows = page.locator('tbody tr');
  await expect(rows).toHaveCount(10);
  await expect(rows.nth(0)).toContainText('I Ragazzi Occhi Cielo');
  await expect(rows.nth(7)).toContainText('BEERMINGHAM');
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
      '/asta/scambi',
      '/asta/scambi?squadra=gooolbrillantino&diamo=C-zaccagni-lazio&riceviamo=C-barella-inter',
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

  // Free players by default.
  await expect(page.getByRole('combobox', { name: 'Proprietario' })).toHaveValue('liberi');
  await expect(table.getByRole('rowheader', { name: /Zaccagni/ })).toHaveCount(0);
  // Every column sorts, the same one again flips the order.
  await table.getByRole('button', { name: 'FV' }).click();
  await expect(page).toHaveURL(/ordine=fv/);
  await expect(table.getByRole('columnheader', { name: /FV/ })).toHaveAttribute(
    'aria-sort',
    'descending',
  );
  await table.getByRole('button', { name: 'FV' }).click();
  await expect(page).toHaveURL(/verso=asc/);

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

  // Compare him with one of ours.
  await page.getByRole('button', { name: 'Confronta Noslin con un mio giocatore' }).click();
  await expect(page).toHaveURL(/vs=A-noslin-lazio/);
  await page.getByRole('combobox', { name: 'Mio giocatore' }).selectOption('A-kolo-muani-juventus');
  const comparison = page.getByRole('table', { name: /Confronto tra Kolo Muani e Noslin/ });
  await expect(comparison.getByRole('rowheader', { name: 'Valore' })).toBeVisible();
  await expect(page.getByText(/Noslin rende circa .* punti in più di Kolo Muani/)).toBeVisible();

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
  // Releases and purchases match: as many players in as out.
  const out = page.getByRole('region', { name: 'Probabili svincoli di BEERMINGHAM' });
  const into = page.getByRole('region', { name: 'Probabili acquisti di BEERMINGHAM' });
  await expect(out.getByRole('listitem').first()).toBeVisible();
  expect(await into.getByRole('listitem').count()).toBe(await out.getByRole('listitem').count());

  const prices = page.getByRole('table', { name: /Prezzi previsti/ });
  await expect(prices.getByRole('rowheader', { name: /Noslin/ })).toBeVisible();

  // The refund rule is a scenario: no refund means fewer credits.
  await expect(page.getByText(/regola del rimborso non è ancora nota/)).toBeVisible();
  await page.getByRole('combobox', { name: 'Rimborso agli svincoli' }).selectOption('nessuno');
  await expect(page).toHaveURL(/rimborso=nessuno/);
  await expect(cards).toHaveCount(10);
});

test('il piano parte dalle nostre scelte e si ricalcola a ogni acquisto', async ({ page }) => {
  await page.goto('/asta/scheda');
  await expect(page).toHaveURL(/\/asta\/piano/);
  await page.evaluate(() => localStorage.removeItem('fantalist-asta-piano-v1'));
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Il nostro piano' })).toBeVisible();

  // Our decisions: sure releases and players we keep.
  await expect(page.getByRole('combobox', { name: 'Scelta per Colombo' })).toHaveValue('release');
  await expect(page.getByRole('combobox', { name: 'Scelta per Orsolini' })).toHaveValue('keep');
  await expect(page.getByRole('combobox', { name: 'Scelta per Kolo Muani' })).toHaveValue('keep');
  await expect(page.getByRole('list', { name: 'Obiettivi: Attaccanti' })).toBeVisible();

  const credits = page.getByTestId('plan-credits');
  const before = Number(await credits.textContent());
  await page.getByRole('searchbox', { name: 'Cerca un giocatore' }).fill('noslin');
  await page
    .getByRole('button', { name: /Noslin/ })
    .first()
    .click();
  await expect(page.getByTestId('plan-advice')).toBeVisible();
  await page.getByRole('spinbutton', { name: 'Prezzo pagato' }).fill('10');
  await page.getByRole('button', { name: 'Preso da noi' }).click();
  await expect(credits).toHaveText(String(before - 10));
  await expect(page.getByText(/Noslin a 10/)).toBeVisible();

  await page.reload();
  await expect(page.getByText(/Noslin a 10/)).toBeVisible();
  await page.getByRole('button', { name: 'Annulla acquisto di Noslin' }).click();
  await expect(credits).toHaveText(String(before));

  // Keeping a player changes the plan, and the choice is remembered.
  await page.getByRole('combobox', { name: 'Scelta per Scamacca' }).selectOption('keep');
  await page.reload();
  await expect(page.getByRole('combobox', { name: 'Scelta per Scamacca' })).toHaveValue('keep');
});

test('gli scambi danno un verdetto sul totale e propongono scambi realistici', async ({ page }) => {
  await page.goto('/asta/piano');
  await page.getByRole('link', { name: 'Scambi' }).click();
  await expect(page).toHaveURL(/\/asta\/scambi/);
  await expect(page.getByRole('heading', { level: 1, name: 'Confronto e scambi' })).toBeVisible();

  // Suggestions at the bottom, never with the players we keep.
  const suggestions = page.getByTestId('trade-suggestion');
  await expect(suggestions.first()).toBeVisible();
  await expect(suggestions.filter({ hasText: /Orsolini|Kolo Muani/ })).toHaveCount(0);

  // Two for one: one verdict for the whole trade.
  await page
    .getByRole('combobox', { name: 'Squadra con cui scambiare' })
    .selectOption('gooolbrillantino');
  await page
    .getByRole('group', { name: 'Diamo: Centrocampisti' })
    .getByRole('checkbox', { name: /Zaccagni/ })
    .check();
  await expect(page.getByTestId('trade-verdict')).toHaveCount(0);
  await page
    .getByRole('group', { name: 'Riceviamo: Centrocampisti' })
    .getByRole('checkbox', { name: /Barella/ })
    .check();
  const verdict = page.getByTestId('trade-verdict');
  await expect(verdict).toBeVisible();
  await expect(verdict).toContainText(/Accetta|Rifiuta|pari/);
  await expect(page).toHaveURL(/diamo=C-zaccagni-lazio/);
  await page.getByRole('button', { name: 'Svuota lo scambio' }).click();
  await expect(verdict).toHaveCount(0);

  // A suggestion loads into the builder and is worth it for us.
  await suggestions.first().getByRole('button', { name: 'Valuta questo scambio' }).click();
  await expect(verdict).toContainText('Accetta');
});
