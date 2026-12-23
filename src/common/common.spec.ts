import { decodeCursor, encodeCursor, InvalidCursorError } from './cursor';
import { slugCandidate, slugify } from './slug';

describe('slugify', () => {
  it.each([
    ['Monsoon Hits Mumbai: Live Updates!', 'monsoon-hits-mumbai-live-updates'],
    ['  Café   Society  ', 'cafe-society'],
    ['!!!', 'article'],
  ])('%s -> %s', (title, slug) => expect(slugify(title)).toBe(slug));

  it('keeps slugs to 80 characters without a trailing dash', () => {
    const slug = slugify('word '.repeat(40));
    expect(slug.length).toBeLessThanOrEqual(80);
    expect(slug.endsWith('-')).toBe(false);
  });

  it('adds a number from the second attempt', () => {
    expect([0, 1, 2].map((n) => slugCandidate('a', n))).toEqual(['a', 'a-2', 'a-3']);
  });
});

describe('cursor', () => {
  it('round-trips', () => {
    const cursor = { publishedAt: '2026-12-01T10:00:00.000Z', id: 'b5e1' };
    expect(decodeCursor(encodeCursor(cursor))).toEqual(cursor);
  });

  it.each(['not base64 json', Buffer.from('[1,2]').toString('base64url'), ''])('rejects %p', (bad) => {
    expect(() => decodeCursor(bad)).toThrow(InvalidCursorError);
  });
});
