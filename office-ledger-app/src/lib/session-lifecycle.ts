export const SESSION_PENDING_LOGIN_KEY = "office-ledger.session.pending-login";
export const SESSION_READY_KEY = "office-ledger.session.ready";
export const SESSION_TAB_ID_KEY = "office-ledger.session.tab-id";
export const BROWSER_SESSION_KEY = "office-ledger.session.browser";
export const ACTIVE_TABS_KEY = "office-ledger.session.active-tabs";
export const DASHBOARD_SPLASH_PENDING_KEY = "office-ledger.dashboard-splash-pending";

function readActiveTabs() {
  if (typeof window === "undefined") {
    return [] as string[];
  }

  try {
    const raw = window.localStorage.getItem(ACTIVE_TABS_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed) ? parsed.filter((value): value is string => typeof value === "string") : [];
  } catch {
    return [];
  }
}

function writeActiveTabs(tabIds: string[]) {
  if (typeof window === "undefined") {
    return;
  }

  if (tabIds.length === 0) {
    window.localStorage.removeItem(ACTIVE_TABS_KEY);
    window.localStorage.removeItem(BROWSER_SESSION_KEY);
    return;
  }

  window.localStorage.setItem(ACTIVE_TABS_KEY, JSON.stringify(tabIds));
  window.localStorage.setItem(BROWSER_SESSION_KEY, "1");
}

export function getSessionTabId() {
  if (typeof window === "undefined") {
    return null;
  }

  const existing = window.sessionStorage.getItem(SESSION_TAB_ID_KEY);
  if (existing) {
    return existing;
  }

  const nextTabId =
    typeof window.crypto?.randomUUID === "function"
      ? window.crypto.randomUUID()
      : `tab-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  window.sessionStorage.setItem(SESSION_TAB_ID_KEY, nextTabId);
  return nextTabId;
}

export function markSessionReady() {
  if (typeof window === "undefined") {
    return;
  }

  window.sessionStorage.setItem(SESSION_READY_KEY, "1");
  window.sessionStorage.removeItem(SESSION_PENDING_LOGIN_KEY);

  const tabId = getSessionTabId();
  if (!tabId) {
    return;
  }

  const activeTabs = readActiveTabs();
  if (!activeTabs.includes(tabId)) {
    writeActiveTabs([...activeTabs, tabId]);
    return;
  }

  writeActiveTabs(activeTabs);
}

export function hasBrowserSession() {
  if (typeof window === "undefined") {
    return false;
  }

  return window.localStorage.getItem(BROWSER_SESSION_KEY) === "1";
}

export function hasTabSessionReady() {
  if (typeof window === "undefined") {
    return false;
  }

  return window.sessionStorage.getItem(SESSION_READY_KEY) === "1";
}

export function isLoginPending() {
  if (typeof window === "undefined") {
    return false;
  }

  return window.sessionStorage.getItem(SESSION_PENDING_LOGIN_KEY) === "1";
}

export function isPageReload() {
  if (typeof window === "undefined") {
    return false;
  }

  const navigationEntry = window.performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
  return navigationEntry?.type === "reload";
}

export function clearSessionLifecycle() {
  if (typeof window === "undefined") {
    return;
  }

  const tabId = window.sessionStorage.getItem(SESSION_TAB_ID_KEY);
  const activeTabs = tabId ? readActiveTabs().filter((activeTabId) => activeTabId !== tabId) : readActiveTabs();

  writeActiveTabs(activeTabs);
  window.sessionStorage.removeItem(SESSION_PENDING_LOGIN_KEY);
  window.sessionStorage.removeItem(SESSION_READY_KEY);
  window.sessionStorage.removeItem(SESSION_TAB_ID_KEY);
}

export function unregisterSessionTab() {
  if (typeof window === "undefined") {
    return;
  }

  const tabId = window.sessionStorage.getItem(SESSION_TAB_ID_KEY);
  if (!tabId) {
    return;
  }

  const activeTabs = readActiveTabs().filter((activeTabId) => activeTabId !== tabId);
  writeActiveTabs(activeTabs);
}
