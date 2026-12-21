/** Our choice for one of our players. */
export type ReleaseChoice = 'release' | 'auto' | 'keep';

/** Our decisions and what happened at the auction so far, saved in the browser. */
export interface PlanState {
  /** Choices changed from the defaults, by player id. */
  choices: Record<string, ReleaseChoice>;
  /** Players we bought, in order, with the price paid. */
  bought: { id: string; price: number }[];
  /** Players bought by someone else. */
  gone: string[];
}

export const PLAN_STORAGE_KEY = 'fantalist-asta-piano-v1';

export const EMPTY_PLAN_STATE: PlanState = { choices: {}, bought: [], gone: [] };

const CHOICES: readonly ReleaseChoice[] = ['release', 'auto', 'keep'];

const isIdList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((id) => typeof id === 'string' && id.trim() !== '');

export function parsePlanState(raw: string | null): PlanState {
  if (raw === null) return EMPTY_PLAN_STATE;
  const data: unknown = JSON.parse(raw);
  if (typeof data !== 'object' || data === null) throw new Error('Piano salvato non valido.');
  const { choices, bought, gone } = data as Record<string, unknown>;
  if (
    typeof choices !== 'object' ||
    choices === null ||
    Array.isArray(choices) ||
    !Object.values(choices).every((c) => CHOICES.includes(c as ReleaseChoice))
  ) {
    throw new Error('Scelte salvate non valide.');
  }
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
    choices: { ...(choices as Record<string, ReleaseChoice>) },
    bought: (bought as { id: string; price: number }[]).map(({ id, price }) => ({ id, price })),
    gone,
  };
}
