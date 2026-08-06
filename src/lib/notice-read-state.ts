import type { NoticeRecord } from "@/lib/workspace-store";

const NOTICE_SEEN_KEY_PREFIX = "office-ledger.notice-seen";
const seenNoticeIdsByUser = new Map<string, Set<string>>();

function getNoticeSeenKey(userId?: string | null) {
  return `${NOTICE_SEEN_KEY_PREFIX}.${userId ?? "guest"}`;
}

function loadSeenNoticeIds(key: string): Set<string> {
  if (typeof window === "undefined") return new Set<string>();
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? new Set(JSON.parse(raw) as string[]) : new Set<string>();
  } catch {
    return new Set<string>();
  }
}

export function getSeenNoticeIds(userId?: string | null) {
  if (typeof window === "undefined") {
    return [] as string[];
  }

  const key = getNoticeSeenKey(userId);
  if (!seenNoticeIdsByUser.has(key)) {
    seenNoticeIdsByUser.set(key, loadSeenNoticeIds(key));
  }
  return [...(seenNoticeIdsByUser.get(key) ?? new Set<string>())];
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
  const key = getNoticeSeenKey(userId);
  seenNoticeIdsByUser.set(key, new Set(nextSeen));
  window.localStorage.setItem(key, JSON.stringify(nextSeen));
  return nextSeen;
}

export function clearSeenNoticeIds(userId?: string | null) {
  if (userId === undefined) {
    seenNoticeIdsByUser.clear();
    return;
  }

  seenNoticeIdsByUser.delete(getNoticeSeenKey(userId));
}
