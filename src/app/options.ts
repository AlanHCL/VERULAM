// The player's choices on the Options page. Sound is kept by the mixer.
export interface Options {
  /** Double health for the squad, and the medic never runs out of medkits. */
  easy: boolean;
  /** Every district can be played without taking the ones before it. */
  explorer: boolean;
}

const KEY = 'verulam.options';

/** Both are off until the player turns them on. */
export function loadOptions(): Options {
  try {
    const o = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Options> | null;
    return { easy: o?.easy === true, explorer: o?.explorer === true };
  } catch {
    return { easy: false, explorer: false };
  }
}

export function saveOptions(o: Options): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(o));
  } catch {
    // Private browsing or full storage: the choice just will not be remembered.
  }
}
