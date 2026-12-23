/**
 * Cursor pagination helpers.
 *
 * A cursor is the sort key of the last row on a page, base64url-encoded so
 * clients treat it as opaque. The next page asks for rows "after" that key:
 *
 *   WHERE (published_at, id) < (:publishedAt, :id) ORDER BY published_at DESC, id DESC
 *
 * Unlike OFFSET, this stays fast on deep pages and doesn't skip or repeat rows
 * when new articles are published between requests.
 */
export interface ArticleCursor {
  publishedAt: string; // ISO timestamp
  id: string;
}

export function encodeCursor(cursor: ArticleCursor): string {
  return Buffer.from(JSON.stringify([cursor.publishedAt, cursor.id])).toString('base64url');
}

export function decodeCursor(value: string): ArticleCursor {
  try {
    const [publishedAt, id] = JSON.parse(Buffer.from(value, 'base64url').toString('utf8'));
    if (typeof publishedAt !== 'string' || typeof id !== 'string' || Number.isNaN(Date.parse(publishedAt))) {
      throw new Error('bad shape');
    }
    return { publishedAt, id };
  } catch {
    throw new InvalidCursorError();
  }
}

export class InvalidCursorError extends Error {
  constructor() {
    super('Invalid cursor');
  }
}
