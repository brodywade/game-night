/** Kept apart from the rules, so the browser never loads the deck and its answers. */

/** Events on a finished timeline, counting the one you start with. */
export const GOAL = 10;

export const yearText = (year: number) => (year < 0 ? `${-year} BC` : year < 1000 ? `AD ${year}` : `${year}`);
export const dateText = (e: { year: number; about: boolean }) => (e.about ? `about ${yearText(e.year)}` : yearText(e.year));

/** Where a spot is, in words. */
export const spotText = (after: number | null, before: number | null) =>
  after === null ? `before ${yearText(before!)}` : before === null ? `after ${yearText(after)}` : after === before ? `at ${yearText(after)}` : `between ${yearText(after)} and ${yearText(before)}`;

/** Picks the color of a card's date. */
export const eraOf = (year: number) => (year < -500 ? 'dawn' : year < 500 ? 'classical' : year < 1500 ? 'medieval' : year < 1800 ? 'early' : year < 1945 ? 'industrial' : 'modern');
