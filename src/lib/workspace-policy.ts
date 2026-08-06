const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;
const scheduleCategories = new Set(["prayer", "lunch", "focus", "other"]);

export interface ScheduledBreakInput {
  id: string;
  name: string;
  start: string;
  end: string;
  category: "prayer" | "lunch" | "focus" | "other";
}

export interface WorkspacePolicyInput {
  officeStartTime?: unknown;
  officeEndTime?: unknown;
  lateThresholdMinutes?: unknown;
  weekendDays?: unknown;
  remoteDaysPerWeek?: unknown;
  requireManagerApproval?: unknown;
  scheduledBreaks?: unknown;
}

export interface NormalizedWorkspacePolicy {
  officeStartTime: string;
  officeEndTime: string;
  lateThresholdMinutes: number;
  weekendDays: number[];
  remoteDaysPerWeek: number;
  requireManagerApproval: boolean;
  scheduledBreaks: ScheduledBreakInput[];
}

export function toMinutes(value: string) {
  const [hour, minute] = value.split(":").map(Number);
  return hour * 60 + minute;
}

export function getCurrentMinutesInTimezone(timezone: string) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date());
  const hour = Number(parts.find((part) => part.type === "hour")?.value ?? "0");
  const minute = Number(parts.find((part) => part.type === "minute")?.value ?? "0");
  return hour * 60 + minute;
}

export function isWithinOfficeHours(
  currentMinutes: number,
  officeStartTime: string,
  officeEndTime: string,
) {
  const startMinutes = toMinutes(officeStartTime);
  const endMinutes = toMinutes(officeEndTime);

  if (startMinutes <= endMinutes) {
    return currentMinutes >= startMinutes && currentMinutes <= endMinutes;
  }

  return currentMinutes >= startMinutes || currentMinutes <= endMinutes;
}

function getMinutesSinceOfficeStart(
  currentMinutes: number,
  officeStartTime: string,
  officeEndTime: string,
) {
  if (!isWithinOfficeHours(currentMinutes, officeStartTime, officeEndTime)) {
    return null;
  }

  const startMinutes = toMinutes(officeStartTime);
  const spansSameDay = startMinutes <= toMinutes(officeEndTime);

  if (spansSameDay) {
    return currentMinutes - startMinutes;
  }

  if (currentMinutes >= startMinutes) {
    return currentMinutes - startMinutes;
  }

  return 1440 - startMinutes + currentMinutes;
}

export function isPastLateThreshold(
  currentMinutes: number,
  officeStartTime: string,
  officeEndTime: string,
  lateThresholdMinutes: number,
) {
  const elapsed = getMinutesSinceOfficeStart(currentMinutes, officeStartTime, officeEndTime);
  if (elapsed === null) {
    return false;
  }

  return elapsed > lateThresholdMinutes;
}

export function shouldRequireManagerApproval(
  role: string | null | undefined,
  status: string,
  requireManagerApproval: boolean,
) {
  if (role !== "employee" || !requireManagerApproval) {
    return false;
  }

  return status === "late" || status === "remote";
}

export function shouldRequireAttendanceReason(
  role: string | null | undefined,
  status: string,
  policy:
    | boolean
    | {
        requireRemoteReason: boolean;
        requireLateReason: boolean;
      },
) {
  if (role !== "employee") return false;
  // Retain the boolean form for older callers while new code uses the two
  // independent server-backed policy flags.
  if (typeof policy === "boolean") return policy && (status === "late" || status === "remote");
  if (status === "late") return policy.requireLateReason;
  if (status === "remote") return policy.requireRemoteReason;
  return false;
}

export function normalizeWorkspacePolicyInput(
  input: WorkspacePolicyInput,
): { ok: true; data: NormalizedWorkspacePolicy } | { ok: false; error: string } {
  const normalizedStart =
    typeof input.officeStartTime === "string" ? input.officeStartTime.trim() : "";
  const normalizedEnd = typeof input.officeEndTime === "string" ? input.officeEndTime.trim() : "";
  const normalizedLateThreshold =
    typeof input.lateThresholdMinutes === "number" && Number.isFinite(input.lateThresholdMinutes)
      ? input.lateThresholdMinutes
      : NaN;
  const normalizedWeekendDays = Array.isArray(input.weekendDays)
    ? input.weekendDays.filter(
        (day): day is number => typeof day === "number" && day >= 0 && day <= 6,
      )
    : [];
  const normalizedRemoteDays =
    typeof input.remoteDaysPerWeek === "number" && Number.isFinite(input.remoteDaysPerWeek)
      ? input.remoteDaysPerWeek
      : NaN;
  const normalizedRequireApproval =
    typeof input.requireManagerApproval === "boolean" ? input.requireManagerApproval : null;
  const normalizedScheduledBreaks = Array.isArray(input.scheduledBreaks)
    ? input.scheduledBreaks
        .filter(
          (schedule): schedule is ScheduledBreakInput =>
            typeof schedule === "object" &&
            schedule !== null &&
            typeof schedule.id === "string" &&
            typeof schedule.name === "string" &&
            typeof schedule.start === "string" &&
            typeof schedule.end === "string" &&
            typeof schedule.category === "string" &&
            scheduleCategories.has(schedule.category) &&
            timePattern.test(schedule.start) &&
            timePattern.test(schedule.end),
        )
        .map((schedule) => ({
          id: schedule.id.trim(),
          name: schedule.name.trim(),
          start: schedule.start.trim(),
          end: schedule.end.trim(),
          category: schedule.category,
        }))
    : [];

  if (!timePattern.test(normalizedStart) || !timePattern.test(normalizedEnd)) {
    return { ok: false, error: "Office start and end times must be valid." };
  }

  if (!Number.isFinite(normalizedLateThreshold) || normalizedLateThreshold < 0) {
    return { ok: false, error: "Late threshold must be a valid non-negative number." };
  }

  if (!Number.isFinite(normalizedRemoteDays) || normalizedRemoteDays < 0) {
    return { ok: false, error: "Remote days per week must be a valid non-negative number." };
  }

  if (
    normalizedWeekendDays.length !==
    (Array.isArray(input.weekendDays) ? input.weekendDays.length : 0)
  ) {
    return { ok: false, error: "Weekend days must use values between 0 and 6." };
  }

  if (normalizedRequireApproval === null) {
    return { ok: false, error: "Require manager approval must be provided." };
  }

  if (
    normalizedScheduledBreaks.length !==
    (Array.isArray(input.scheduledBreaks) ? input.scheduledBreaks.length : 0)
  ) {
    return { ok: false, error: "Scheduled breaks contain invalid values." };
  }

  return {
    ok: true,
    data: {
      officeStartTime: normalizedStart,
      officeEndTime: normalizedEnd,
      lateThresholdMinutes: normalizedLateThreshold,
      weekendDays: normalizedWeekendDays,
      remoteDaysPerWeek: normalizedRemoteDays,
      requireManagerApproval: normalizedRequireApproval,
      scheduledBreaks: normalizedScheduledBreaks,
    },
  };
}

export function getDatePartsInTimezone(date: Date, timezone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const year = parts.find((part) => part.type === "year")?.value ?? "1970";
  const month = parts.find((part) => part.type === "month")?.value ?? "01";
  const day = parts.find((part) => part.type === "day")?.value ?? "01";
  return { year, month, day, isoDate: `${year}-${month}-${day}` };
}

export function getTodayInTimezone(timezone: string) {
  return getDatePartsInTimezone(new Date(), timezone).isoDate;
}

export function getDayOfWeekForISODate(isoDate: string, timezone = "UTC") {
  const date = new Date(`${isoDate}T12:00:00.000Z`);
  const weekday = new Intl.DateTimeFormat("en-US", { timeZone: timezone, weekday: "short" }).format(
    date,
  );
  return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(weekday);
}

export function isWeekendDate(isoDate: string, weekendDays: number[] = [5, 6], timezone = "UTC") {
  return weekendDays.includes(getDayOfWeekForISODate(isoDate, timezone));
}

export function isWorkingDay(params: {
  isoDate: string;
  weekendDays?: number[];
  timezone?: string;
  officeHolidayDates?: string[];
}) {
  const weekend = isWeekendDate(
    params.isoDate,
    params.weekendDays ?? [5, 6],
    params.timezone ?? "UTC",
  );
  const holiday = (params.officeHolidayDates ?? []).includes(params.isoDate);
  return !weekend && !holiday;
}

export function countWorkingDays(params: {
  startDate: string;
  endDate: string;
  weekendDays?: number[];
  timezone?: string;
  officeHolidayDates?: string[];
}) {
  const start = new Date(`${params.startDate}T12:00:00.000Z`);
  const end = new Date(`${params.endDate}T12:00:00.000Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) return 0;
  let count = 0;
  for (let cursor = new Date(start); cursor <= end; cursor.setUTCDate(cursor.getUTCDate() + 1)) {
    const isoDate = cursor.toISOString().slice(0, 10);
    if (
      isWorkingDay({
        isoDate,
        weekendDays: params.weekendDays,
        timezone: params.timezone,
        officeHolidayDates: params.officeHolidayDates,
      })
    ) {
      count += 1;
    }
  }
  return count;
}
