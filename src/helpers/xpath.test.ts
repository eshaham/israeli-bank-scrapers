import { xpathTextLiteral } from './xpath';

describe('xpathTextLiteral', () => {
  it('wraps a plain value in single quotes', () => {
    expect(xpathTextLiteral('123-456')).toBe("'123-456'");
  });

  it('keeps slashes and digits unchanged', () => {
    expect(xpathTextLiteral('12/34')).toBe("'12/34'");
  });

  it('uses double quotes when the value contains a single quote', () => {
    expect(xpathTextLiteral("O'Brien")).toBe('"O\'Brien"');
  });

  it('builds a concat() when the value contains both quote types', () => {
    expect(xpathTextLiteral('a\'b"c')).toBe("concat('a', \"'\", 'b\"c')");
  });

  it('handles a value that ends with a quote', () => {
    expect(xpathTextLiteral('a\'b"')).toBe("concat('a', \"'\", 'b\"')");
  });

  it('keeps a single-quote injection inside a double-quoted literal', () => {
    const injected = "') or '1'='1";
    expect(xpathTextLiteral(injected)).toBe("\"') or '1'='1\"");
  });

  it('does not let an injected fragment escape when both quote types are present', () => {
    const injected = '\')] | //*[contains(text(), "x")] | //';
    const literal = xpathTextLiteral(injected);

    expect(literal.startsWith('concat(')).toBe(true);
    expect(literal.endsWith(')')).toBe(true);
    expect(literal).toContain('"\'"');
  });

  it('round-trips an empty value', () => {
    expect(xpathTextLiteral('')).toBe("''");
  });
});
