/**
 * Builds a safe XPath 1.0 string literal for a value embedded in an expression.
 *
 * Values taken from a page or a server are untrusted. Interpolating them into a
 * selector without quoting lets a crafted value close the literal and change the
 * expression. This helper always returns a single, fully quoted string literal.
 */
export function xpathTextLiteral(value: string): string {
  if (!value.includes("'")) {
    return `'${value}'`;
  }
  if (!value.includes('"')) {
    return `"${value}"`;
  }
  const parts = value.split("'").map(part => `'${part}'`);
  return `concat(${parts.join(', "\'", ')})`;
}
