import type { NoticeRecord } from "@/lib/workspace-store";

const NOTICE_SEEN_KEY_PREFIX = "office-ledger.notice-seen";

function getNoticeSeenKey(userId?: string | null) {
  return `${NOTICE_SEEN_KEY_PREFIX}.${userId ?? "guest"}`;
}

export function getSeenNoticeIds(userId?: string | null) {
  if (typeof window === "undefined") {
    return [] as string[];
  }

  try {
    const raw = window.localStorage.getItem(getNoticeSeenKey(userId));
    if (!raw) {
      return [];
    }

    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.filter((entry): entry is string => typeof entry === "string") : [];
  } catch {
    return [];
  }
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
  window.localStorage.setItem(getNoticeSeenKey(userId), JSON.stringify(nextSeen));
  return nextSeen;
}
