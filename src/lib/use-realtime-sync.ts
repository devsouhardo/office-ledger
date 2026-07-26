"use client";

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

export function useRealtimeSync(enabled: boolean, handlers: RealtimeSyncHandlers) {
  const handlersRef = useRef(handlers);
  useEffect(() => {
    handlersRef.current = handlers;
  });

  useEffect(() => {
    if (!enabled) return;

    const supabase = createSupabaseBrowserClient();

    const channel = supabase
      .channel("workspace-realtime")
      .on("postgres_changes", { event: "*", schema: "public", table: "attendance_records" }, () =>
        handlersRef.current.onAttendanceChange(),
      )
      .on("postgres_changes", { event: "*", schema: "public", table: "notifications" }, () =>
        handlersRef.current.onNotificationsChange(),
      )
      .on("postgres_changes", { event: "*", schema: "public", table: "tasks" }, () =>
        handlersRef.current.onTasksChange(),
      )
      .on("postgres_changes", { event: "*", schema: "public", table: "meetings" }, () =>
        handlersRef.current.onMeetingsChange(),
      )
      .on("postgres_changes", { event: "*", schema: "public", table: "complaints" }, () =>
        handlersRef.current.onComplaintsChange(),
      )
      .on("postgres_changes", { event: "*", schema: "public", table: "announcements" }, () =>
        handlersRef.current.onNoticesChange(),
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [enabled]);
}
