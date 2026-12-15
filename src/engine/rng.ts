/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type RNG = {
  rand: () => number;
  randInt: (min: number, max: number) => number;
  pick: <T>(arr: T[]) => T;
  shuffle: <T>(arr: T[]) => T[];
};

export function createRNG(seed: number = 12345): RNG {
  let s = seed | 0;
  
  const rand = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const randInt = (min: number, max: number) => {
    return Math.floor(rand() * (max - min + 1)) + min;
  };

  const pick = <T>(arr: T[]): T => {
    if (arr.length === 0) return undefined as unknown as T;
    return arr[Math.floor(rand() * arr.length)];
  };

  const shuffle = <T>(arr: T[]): T[] => {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  };

  return { rand, randInt, pick, shuffle };
}

export const createMulberry32 = createRNG;

export const defaultRNG: RNG = {
  rand: () => Math.random(),
  randInt: (min, max) => Math.floor(Math.random() * (max - min + 1)) + min,
  pick: (arr) => arr[Math.floor(Math.random() * arr.length)],
  shuffle: (arr) => [...arr].sort(() => Math.random() - 0.5)
};

let activeRNG: RNG = defaultRNG;

export function setActiveRNG(rng: RNG) {
  activeRNG = rng;
}

export function getRNG(): RNG {
  return activeRNG;
}
