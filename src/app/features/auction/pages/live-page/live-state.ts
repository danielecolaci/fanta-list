/** What happened so far during the auction, saved in the browser. */
export interface LiveState {
  /** Our players released; null until we change the plan's choice. */
  released: string[] | null;
  /** Players we bought, in order, with the price paid. */
  bought: { id: string; price: number }[];
  /** Players bought by someone else. */
  gone: string[];
}

export const LIVE_STORAGE_KEY = 'fantalist-asta-live-v1';

export const EMPTY_LIVE: LiveState = { released: null, bought: [], gone: [] };

const isIdList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((id) => typeof id === 'string' && id.trim() !== '');

export function parseLiveState(raw: string | null): LiveState {
  if (raw === null) return EMPTY_LIVE;
  const data: unknown = JSON.parse(raw);
  if (typeof data !== 'object' || data === null) throw new Error('Scheda salvata non valida.');
  const { released, bought, gone } = data as Record<string, unknown>;
  if (released !== null && !isIdList(released)) throw new Error('Svincoli salvati non validi.');
  if (!isIdList(gone)) throw new Error('Giocatori presi da altri non validi.');
  if (
    !Array.isArray(bought) ||
    !bought.every(
      (b: unknown) =>
        typeof b === 'object' &&
        b !== null &&
        typeof (b as { id: unknown }).id === 'string' &&
        Number.isInteger((b as { price: unknown }).price) &&
        (b as { price: number }).price >= 1,
    )
  ) {
    throw new Error('Acquisti salvati non validi.');
  }
  return {
    released,
    bought: (bought as { id: string; price: number }[]).map(({ id, price }) => ({ id, price })),
    gone,
  };
}
