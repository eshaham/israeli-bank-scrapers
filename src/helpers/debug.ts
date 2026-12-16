import debug from 'debug';

export function getDebug(name: string) {
  return debug(`israeli-bank-scrapers:${name}`);
}

/**
 * Masks an identifier (account number, phone number) for log output, keeping only its last
 * 4 characters so accounts can still be told apart. Debug logs are often pasted into issues.
 */
export function maskIdentifier(value: string | number | null | undefined): string {
  const text = value == null ? '' : String(value);
  return text.length > 4 ? `****${text.slice(-4)}` : '****';
}
