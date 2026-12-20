/**
 * All money is stored and calculated as integer paise (1 INR = 100 paise).
 * Never use floating point for financial values.
 */
export type Paise = number;

export function assertPaise(value: number, label = 'amount'): Paise {
  if (!Number.isSafeInteger(value)) throw new Error(`${label} must be an integer number of paise`);
  return value;
}

export function rupeesToPaise(rupees: number): Paise {
  return Math.round(rupees * 100);
}

/** Percentage given in basis points (1% = 100 bps) to keep it integral. Rounds half up. */
export function percentOf(amount: Paise, basisPoints: number): Paise {
  assertPaise(amount);
  return Math.floor((amount * basisPoints + 5000) / 10000);
}

export function sumPaise(values: Paise[]): Paise {
  return values.reduce((acc, v) => acc + assertPaise(v), 0);
}

export function formatINR(paise: Paise): string {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(paise / 100);
}
