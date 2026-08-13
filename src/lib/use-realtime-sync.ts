"use client";

import type { RealtimeChannel } from "@supabase/supabase-js";
import { useEffect, useRef } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export const INBOX_REALTIME_EVENT = "office-ledger:inbox-updated";

export type RealtimeSyncHandlers = {
  onAttendanceChange?: () => void;
  onInboxChange?: () => void;
  onNotificationsChange?: () => void;
  onTasksChange?: () => void;
  onMeetingsChange?: () => void;
  onComplaintsChange?: () => void;
  onNoticesChange?: () => void;
};

/** Ids the subscriptions are scoped to. Bindings whose id is missing are simply not opened. */
export type RealtimeSyncScope = {
  locationId?: string | null;
  membershipId?: string | null;
};

// Each event triggers a full list refetch, so a burst -- a manager approving twenty
// attendance records -- used to cost twenty refetches. Collapse a burst into one.
const REFETCH_DEBOUNCE_MS = 600;

export function useRealtimeSync(
  enabled: boolean,
  scope: RealtimeSyncScope,
  handlers: RealtimeSyncHandlers,
) {
  const handlersRef = useRef(handlers);
  useEffect(() => {
    handlersRef.current = handlers;
  });

  const { locationId, membershipId } = scope;
  const attendanceEnabled = Boolean(handlers.onAttendanceChange);
  const inboxEnabled = Boolean(handlers.onInboxChange);
  const notificationsEnabled = Boolean(handlers.onNotificationsChange);
  const tasksEnabled = Boolean(handlers.onTasksChange);
  const meetingsEnabled = Boolean(handlers.onMeetingsChange);
  const complaintsEnabled = Boolean(handlers.onComplaintsChange);
  const noticesEnabled = Boolean(handlers.onNoticesChange);

  useEffect(() => {
    if (!enabled) return;
    if (!locationId && !membershipId) return;

    const supabase = createSupabaseBrowserClient();
    const timers = new Map<string, ReturnType<typeof setTimeout>>();

    const debounced = (key: string, run: () => void) => () => {
      const pending = timers.get(key);
      if (pending) clearTimeout(pending);
      timers.set(key, setTimeout(run, REFETCH_DEBOUNCE_MS));
    };

    let channel: RealtimeChannel = supabase.channel(
      `workspace-realtime:${locationId ?? "none"}:${membershipId ?? "none"}`,
    );

    // Without a filter every write in every organization woke every connected client, and
    // each wake-up was a full-list refetch -- N clients × M tenant-wide writes per minute.
    const bind = (table: string, filter: string, run: () => void) => {
      channel = channel.on(
        "postgres_changes",
        { event: "*", schema: "public", table, filter },
        debounced(table, run),
      );
    };

    if (locationId) {
      const inWorkspace = `location_id=eq.${locationId}`;
      if (attendanceEnabled)
        bind("attendance_records", inWorkspace, () => handlersRef.current.onAttendanceChange?.());
      if (inboxEnabled) {
        for (const table of [
          "memberships",
          "leave_requests",
          "half_day_requests",
          "holiday_change_requests",
        ]) {
          bind(table, inWorkspace, () => handlersRef.current.onInboxChange?.());
        }
      }
      if (tasksEnabled) bind("tasks", inWorkspace, () => handlersRef.current.onTasksChange?.());
      if (meetingsEnabled)
        bind("meetings", inWorkspace, () => handlersRef.current.onMeetingsChange?.());
      if (complaintsEnabled)
        bind("complaints", inWorkspace, () => handlersRef.current.onComplaintsChange?.());
      if (noticesEnabled)
        bind("announcements", inWorkspace, () => handlersRef.current.onNoticesChange?.());
    }

    // Notifications are per-recipient, not per-workspace: a colleague's notification is
    // never something this client needs to refetch for.
    if (membershipId && notificationsEnabled) {
      bind("notifications", `recipient_membership_id=eq.${membershipId}`, () =>
        handlersRef.current.onNotificationsChange?.(),
      );
    }

    channel.subscribe();

    return () => {
      for (const timer of timers.values()) clearTimeout(timer);
      timers.clear();
      supabase.removeChannel(channel);
    };
  }, [
    attendanceEnabled,
    complaintsEnabled,
    enabled,
    inboxEnabled,
    locationId,
    meetingsEnabled,
    membershipId,
    noticesEnabled,
    notificationsEnabled,
    tasksEnabled,
  ]);
}
