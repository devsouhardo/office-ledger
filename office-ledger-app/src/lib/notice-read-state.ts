import type { NoticeRecord } from "@/lib/workspace-store";

const NOTICE_SEEN_KEY_PREFIX = "office-ledger.notice-seen";
const seenNoticeIdsByUser = new Map<string, Set<string>>();

function getNoticeSeenKey(userId?: string | null) {
  return `${NOTICE_SEEN_KEY_PREFIX}.${userId ?? "guest"}`;
}

export function getSeenNoticeIds(userId?: string | null) {
  if (typeof window === "undefined") {
    return [] as string[];
  }

  return [...(seenNoticeIdsByUser.get(getNoticeSeenKey(userId)) ?? new Set<string>())];
}

export function getUnseenNoticeIds(notices: NoticeRecord[], userId?: string | null) {
  const seen = new Set(getSeenNoticeIds(userId));
  return notices.filter((notice) => !seen.has(notice.id)).map((notice) => notice.id);
}

export function markNoticesSeen(noticeIds: string[], userId?: string | null) {
  if (typeof window === "undefined") {
    return [] as string[];
  }

  const nextSeen = Array.from(new Set([...getSeenNoticeIds(userId), ...noticeIds]));
  seenNoticeIdsByUser.set(getNoticeSeenKey(userId), new Set(nextSeen));
  return nextSeen;
}

export function clearSeenNoticeIds(userId?: string | null) {
  if (userId === undefined) {
    seenNoticeIdsByUser.clear();
    return;
  }

  seenNoticeIdsByUser.delete(getNoticeSeenKey(userId));
}
