/**
 * The publish workflow, as plain rules with no database code so it is easy to test.
 *
 *   draft --submit--> in_review --publish--> published
 *     ^                  |
 *     +-----return-------+
 */
export enum ArticleStatus {
  Draft = 'draft',
  InReview = 'in_review',
  Published = 'published',
}

export type WorkflowAction = 'submit' | 'publish' | 'return';

const TRANSITIONS: Record<WorkflowAction, { from: ArticleStatus; to: ArticleStatus }> = {
  submit: { from: ArticleStatus.Draft, to: ArticleStatus.InReview },
  publish: { from: ArticleStatus.InReview, to: ArticleStatus.Published },
  return: { from: ArticleStatus.InReview, to: ArticleStatus.Draft },
};

export class InvalidTransitionError extends Error {
  constructor(action: WorkflowAction, status: ArticleStatus) {
    super(`Cannot ${action} an article that is ${status}`);
  }
}

/** Returns the new status, or throws if the action isn't allowed from `status`. */
export function nextStatus(status: ArticleStatus, action: WorkflowAction): ArticleStatus {
  const rule = TRANSITIONS[action];
  if (rule.from !== status) throw new InvalidTransitionError(action, status);
  return rule.to;
}
