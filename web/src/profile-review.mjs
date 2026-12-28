// Only the current account's authenticated /me response may decide its edit gate.
// Unrecognized/missing flags are not "approved" and never treat a draft as publicly visible.
export const profileReviewState = me =>
  me?.profilePending === true ? 'pending' : me?.profilePending === false ? 'ready' : 'unknown';
export const isProfileReviewAccepted = response =>
  response?.status === 'review';
export const isProfileReviewPendingError = error =>
  error?.code === 'profile_review_pending';
