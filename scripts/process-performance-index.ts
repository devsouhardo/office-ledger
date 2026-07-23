#!/usr/bin/env node

/* eslint-disable @typescript-eslint/no-require-imports */
const { existsSync, readFileSync, writeFileSync } = require("node:fs") as typeof import("node:fs");
const { basename } = require("node:path") as typeof import("node:path");

type CsvRow = Record<string, string>;
type OutputFormat = "csv" | "json";
type RankBy = "performance_index" | "attendance_percentage" | "productivity_index";

const RANKING_CHOICES: Record<RankBy, string> = {
  performance_index: "Performance_Index",
  attendance_percentage: "Attendance_Percentage",
  productivity_index: "Productivity_Index",
};

interface CliOptions {
  inputCsv: string;
  output?: string;
  format: OutputFormat;
  rankBy: RankBy;
  dailyOfficeHours?: number;
  expectedWorkingDays?: number;
}

function printUsage() {
  const command = basename(process.argv[1] ?? "process-performance-index.ts");
  console.error(`Usage: ${command} <input_csv> [--output <path>] [--format csv|json] [--rank-by performance_index|attendance_percentage|productivity_index] [--daily-office-hours <number>] [--expected-working-days <number>]`);
}

function readOptionValue(args: string[], index: number, flag: string) {
  const value = args[index + 1];
  if (!value || value.startsWith("--")) {
    throw new Error(`${flag} requires a value.`);
  }
  return value;
}

function parsePositiveNumber(raw: string, flag: string) {
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`${flag} must be a positive number.`);
  }
  return value;
}

function parseCliOptions(args: string[]): CliOptions {
  let inputCsv = "";
  let output: string | undefined;
  let format: OutputFormat = "csv";
  let rankBy: RankBy = "performance_index";
  let dailyOfficeHours: number | undefined;
  let expectedWorkingDays: number | undefined;

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];

    if (arg === "--output") {
      output = readOptionValue(args, index, arg);
      index += 1;
      continue;
    }

    if (arg === "--format") {
      const value = readOptionValue(args, index, arg);
      if (value !== "csv" && value !== "json") {
        throw new Error("--format must be csv or json.");
      }
      format = value;
      index += 1;
      continue;
    }

    if (arg === "--rank-by") {
      const value = readOptionValue(args, index, arg);
      if (value !== "performance_index" && value !== "attendance_percentage" && value !== "productivity_index") {
        throw new Error("--rank-by must be performance_index, attendance_percentage, or productivity_index.");
      }
      rankBy = value;
      index += 1;
      continue;
    }

    if (arg === "--daily-office-hours") {
      dailyOfficeHours = parsePositiveNumber(readOptionValue(args, index, arg), arg);
      index += 1;
      continue;
    }

    if (arg === "--expected-working-days") {
      expectedWorkingDays = Math.round(parsePositiveNumber(readOptionValue(args, index, arg), arg));
      index += 1;
      continue;
    }

    if (arg.startsWith("--")) {
      throw new Error(`Unknown option: ${arg}`);
    }

    if (inputCsv) {
      throw new Error(`Unexpected argument: ${arg}`);
    }
    inputCsv = arg;
  }

  if (!inputCsv) {
    throw new Error("Input CSV path is required.");
  }

  return { inputCsv, output, format, rankBy, dailyOfficeHours, expectedWorkingDays };
}

function parseNumber(raw: string | undefined, defaultValue = 0) {
  if (raw === undefined) {
    return defaultValue;
  }

  const trimmed = String(raw).trim();
  if (!trimmed) {
    return defaultValue;
  }

  const value = Number(trimmed);
  return Number.isFinite(value) ? value : defaultValue;
}

function parseInteger(raw: string | undefined, defaultValue = 0) {
  return Math.round(parseNumber(raw, defaultValue));
}

function roundMetric(value: number) {
  return Number(value.toFixed(2));
}

function splitCsvRecord(record: string) {
  const cells: string[] = [];
  let cell = "";
  let quoted = false;

  for (let index = 0; index < record.length; index += 1) {
    const char = record[index];
    const next = record[index + 1];

    if (char === "\"") {
      if (quoted && next === "\"") {
        cell += "\"";
        index += 1;
      } else {
        quoted = !quoted;
      }
      continue;
    }

    if (char === "," && !quoted) {
      cells.push(cell);
      cell = "";
      continue;
    }

    cell += char;
  }

  cells.push(cell);
  return cells;
}

function splitCsvRecords(content: string) {
  const records: string[] = [];
  let record = "";
  let quoted = false;

  for (let index = 0; index < content.length; index += 1) {
    const char = content[index];
    const next = content[index + 1];

    if (char === "\"") {
      record += char;
      if (quoted && next === "\"") {
        record += next;
        index += 1;
      } else {
        quoted = !quoted;
      }
      continue;
    }

    if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && next === "\n") {
        index += 1;
      }
      records.push(record);
      record = "";
      continue;
    }

    record += char;
  }

  if (record || content.endsWith("\n") || content.endsWith("\r")) {
    records.push(record);
  }

  return records.filter((item, index) => index === 0 || item.length > 0);
}

function parseCsv(content: string) {
  const normalizedContent = content.replace(/^\uFEFF/, "");
  const records = splitCsvRecords(normalizedContent);
  if (records.length === 0) {
    return [];
  }

  const headers = splitCsvRecord(records[0]);
  const rows: CsvRow[] = [];

  for (const record of records.slice(1)) {
    const cells = splitCsvRecord(record);
    const row: CsvRow = {};
    headers.forEach((header, index) => {
      row[header] = cells[index] ?? "";
    });
    rows.push(row);
  }

  return rows;
}

function escapeCsvCell(value: string) {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replaceAll("\"", "\"\"")}"`;
  }
  return value;
}

function toCsv(rows: CsvRow[]) {
  if (rows.length === 0) {
    return "";
  }

  const headers = Object.keys(rows[0]);
  const lines = [headers.map(escapeCsvCell).join(",")];
  for (const row of rows) {
    lines.push(headers.map((header) => escapeCsvCell(row[header] ?? "")).join(","));
  }
  return `${lines.join("\n")}\n`;
}

function calculateMetrics(row: CsvRow, dailyOfficeHoursOverride?: number, expectedWorkingDaysOverride?: number) {
  const present = parseNumber(row["Present (Count)"]);
  const late = parseNumber(row["Late (Count)"]);
  const halfDay = parseNumber(row["Half_Day (Count)"]);
  const absent = parseNumber(row["Absent (No-show count)"] || row.Absent);
  const paidLeave = parseNumber(row["Paid_Leave (Counts)"] || row.Paid_Leave);
  const sickLeave = parseNumber(row["Sick_Leave (Counts)"] || row.Sick_Leave);
  const casualLeave = parseNumber(row["Casual_Leave (Counts)"] || row.Casual_Leave);
  const unpaidLeave = parseNumber(row["Unpaid_Leave (Counts)"] || row.Unpaid_Leave);
  const totalWorkingHours = parseNumber(
    row["Total_Working_Hours (Decimal system, e.g., 173.5)"] || row.Total_Working_Hours,
  );
  const dailyOfficeHours =
    dailyOfficeHoursOverride ??
    parseNumber(row["Daily_Office_Hours (A constant input, e.g., 8)"] || row.Daily_Office_Hours);
  const expectedWorkingDays =
    expectedWorkingDaysOverride ??
    parseInteger(row["Expected_Working_Days (A constant input, e.g., 26)"] || row.Expected_Working_Days);

  const approvedLeaves = paidLeave + sickLeave + casualLeave;
  const unapprovedLeave = absent + unpaidLeave;
  const latePenalty = Math.floor(late / 3);
  const attendanceScore = present + late + halfDay - (latePenalty + halfDay * 0.5 + unapprovedLeave);
  const effectiveExpectedDays = Math.max(expectedWorkingDays - approvedLeaves, 0);
  const attendancePercentage =
    effectiveExpectedDays > 0 ? (attendanceScore / effectiveExpectedDays) * 100 : 0;
  const productivityIndex =
    effectiveExpectedDays > 0 && dailyOfficeHours > 0
      ? (totalWorkingHours / (effectiveExpectedDays * dailyOfficeHours)) * 100
      : 0;
  const performanceIndex = (attendancePercentage + productivityIndex) / 2;

  return {
    Daily_Office_Hours: roundMetric(dailyOfficeHours),
    Expected_Working_Days: expectedWorkingDays,
    Approved_Leaves: roundMetric(approvedLeaves),
    Unapproved_Leave: roundMetric(unapprovedLeave),
    Attendance_Score: roundMetric(attendanceScore),
    Attendance_Percentage: roundMetric(attendancePercentage),
    Productivity_Index: roundMetric(productivityIndex),
    Performance_Index: roundMetric(performanceIndex),
  };
}

function processRows(
  rows: CsvRow[],
  rankBy: RankBy,
  dailyOfficeHoursOverride?: number,
  expectedWorkingDaysOverride?: number,
) {
  const processed = rows.map((row) => {
    const metrics = calculateMetrics(row, dailyOfficeHoursOverride, expectedWorkingDaysOverride);
    return Object.fromEntries([
      ...Object.entries(row),
      ...Object.entries(metrics).map(([key, value]) => [key, String(value)]),
    ]) as CsvRow;
  });

  const metricKey = RANKING_CHOICES[rankBy];
  processed.sort((left, right) => {
    const metricDelta = parseNumber(right[metricKey]) - parseNumber(left[metricKey]);
    if (metricDelta !== 0) {
      return metricDelta;
    }

    const nameDelta = (left.Employee_Name ?? "").localeCompare(right.Employee_Name ?? "");
    if (nameDelta !== 0) {
      return nameDelta;
    }

    return (left.Employee_ID ?? "").localeCompare(right.Employee_ID ?? "");
  });

  processed.forEach((row, index) => {
    row.Rank = String(index + 1);
  });

  return processed;
}

function main() {
  const options = parseCliOptions(process.argv.slice(2));
  if (!existsSync(options.inputCsv)) {
    throw new Error(`Input file not found: ${options.inputCsv}`);
  }

  const rows = parseCsv(readFileSync(options.inputCsv, "utf8"));
  const processed = processRows(rows, options.rankBy, options.dailyOfficeHours, options.expectedWorkingDays);
  const output = options.format === "json" ? `${JSON.stringify(processed, null, 2)}\n` : toCsv(processed);

  if (options.output) {
    writeFileSync(options.output, output, "utf8");
    return;
  }

  process.stdout.write(output);
}

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  printUsage();
  process.exitCode = 1;
}
