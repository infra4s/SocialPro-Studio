export const CONFLICT_WINDOW_MINUTES = 30;

type ConflictPost = {
  id: string;
  instagram_account_id: string | null;
  scheduled_at: string | null;
  status: string;
};

const IGNORED_STATUS = ["published", "failed"];

/** Returns the ids of posts scheduled too close to another post of the same account. */
export function findConflicts<T extends ConflictPost>(posts: T[], windowMinutes = CONFLICT_WINDOW_MINUTES) {
  const windowMs = windowMinutes * 60_000;
  const conflicts = new Map<string, T[]>();
  const relevant = posts.filter(
    (p) => p.scheduled_at && p.instagram_account_id && !IGNORED_STATUS.includes(p.status),
  );

  for (let i = 0; i < relevant.length; i++) {
    for (let j = i + 1; j < relevant.length; j++) {
      const a = relevant[i]!;
      const b = relevant[j]!;
      if (a.instagram_account_id !== b.instagram_account_id) continue;
      const diff = Math.abs(new Date(a.scheduled_at!).getTime() - new Date(b.scheduled_at!).getTime());
      if (diff > windowMs) continue;
      conflicts.set(a.id, [...(conflicts.get(a.id) ?? []), b]);
      conflicts.set(b.id, [...(conflicts.get(b.id) ?? []), a]);
    }
  }
  return conflicts;
}

/** Posts of the same account within the window of a candidate date, excluding the post itself. */
export function conflictsForDate<T extends ConflictPost>(
  posts: T[],
  accountId: string | null,
  when: Date,
  excludeId?: string,
  windowMinutes = CONFLICT_WINDOW_MINUTES,
) {
  if (!accountId || Number.isNaN(when.getTime())) return [];
  const windowMs = windowMinutes * 60_000;
  return posts.filter(
    (p) =>
      p.id !== excludeId &&
      p.instagram_account_id === accountId &&
      p.scheduled_at &&
      !IGNORED_STATUS.includes(p.status) &&
      Math.abs(new Date(p.scheduled_at).getTime() - when.getTime()) <= windowMs,
  );
}
