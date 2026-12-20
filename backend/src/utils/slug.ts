import crypto from 'crypto';

export function slugify(s: string, max = 60): string {
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, max)
    .replace(/-+$/g, '');
}

/** slug plus a short random suffix, e.g. "queen-bed-x7k2" */
export function uniqueSlug(s: string): string {
  return `${slugify(s, 70) || 'item'}-${crypto.randomBytes(3).toString('base64url').toLowerCase().replace(/[^a-z0-9]/g, 'x')}`;
}

/** Escapes user input for use inside a RegExp. */
export function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
