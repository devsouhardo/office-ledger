"use client";

import type { RealtimeChannel } from "@supabase/supabase-js";
import { useEffect, useRef } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export type RealtimeSyncHandlers = {
  onAttendanceChange: () => void;
  onNotificationsChange: () => void;
  onTasksChange: () => void;
  onMeetingsChange: () => void;
  onComplaintsChange: () => void;
  onNoticesChange: () => void;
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
      bind("attendance_records", inWorkspace, () => handlersRef.current.onAttendanceChange());
      bind("tasks", inWorkspace, () => handlersRef.current.onTasksChange());
      bind("meetings", inWorkspace, () => handlersRef.current.onMeetingsChange());
      bind("complaints", inWorkspace, () => handlersRef.current.onComplaintsChange());
      bind("announcements", inWorkspace, () => handlersRef.current.onNoticesChange());
    }

    // Notifications are per-recipient, not per-workspace: a colleague's notification is
    // never something this client needs to refetch for.
    if (membershipId) {
      bind("notifications", `recipient_membership_id=eq.${membershipId}`, () =>
        handlersRef.current.onNotificationsChange(),
      );
    }

    channel.subscribe();

    return () => {
      for (const timer of timers.values()) clearTimeout(timer);
      timers.clear();
      supabase.removeChannel(channel);
    };
  }, [enabled, locationId, membershipId]);
}
