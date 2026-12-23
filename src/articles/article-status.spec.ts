import { ArticleStatus, InvalidTransitionError, nextStatus } from './article-status';

describe('publish workflow', () => {
  it('moves a draft through review to published', () => {
    const inReview = nextStatus(ArticleStatus.Draft, 'submit');
    expect(inReview).toBe(ArticleStatus.InReview);
    expect(nextStatus(inReview, 'publish')).toBe(ArticleStatus.Published);
  });

  it('lets an editor send an article back to draft', () => {
    expect(nextStatus(ArticleStatus.InReview, 'return')).toBe(ArticleStatus.Draft);
  });

  it.each([
    [ArticleStatus.Draft, 'publish'],
    [ArticleStatus.Published, 'submit'],
    [ArticleStatus.Published, 'publish'],
    [ArticleStatus.Draft, 'return'],
  ] as const)('refuses %s -> %s', (status, action) => {
    expect(() => nextStatus(status, action)).toThrow(InvalidTransitionError);
  });
});
