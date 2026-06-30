import { writeFileSync } from "fs"

const PROJECT_URL = "https://arwlutmrfiuoswedacwn.supabase.co"
const SERVICE_ROLE_KEY = "sb_secret_FnPDUNhyVSqMG8rvfiXBzA_8GBJ6hvX"

async function fetchOpenApiSchema() {
  const res = await fetch(`${PROJECT_URL}/rest/v1/`, {
    headers: {
      apikey: SERVICE_ROLE_KEY,
      Authorization: `Bearer ${SERVICE_ROLE_KEY}`,
    },
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${await res.text()}`)
  return res.json()
}

const TYPE_MAP = {
  uuid: "uuid",
  boolean: "boolean",
  jsonb: "jsonb",
  inet: "inet",
  cidr: "cidr",
  "timestamp with time zone": "timestamptz",
  "timestamp without time zone": "timestamp",
  "time without time zone": "time",
  "time with time zone": "timetz",
  date: "date",
  smallint: "smallint",
  integer: "integer",
  bigint: "bigint",
  numeric: "numeric",
  real: "real",
  "double precision": "double precision",
  text: "text",
  "character varying": "text",
  character: "text",
  bytea: "bytea",
}

const COLUMN_ENUM_MAP = {
  "app_users.system_role": "system_role",
  "memberships.role": "membership_role",
  "memberships.status": "membership_status",
  "attendance_records.check_in_mode": "check_in_mode",
  "attendance_records.late_review_status": "late_review_status",
  "attendance_records.remote_approval_status": "remote_approval_status",
  "attendance_records.missing_checkout_status": "missing_checkout_status",
  "leave_requests.leave_type": "leave_type",
  "leave_requests.status": "request_status",
  "half_day_requests.half": "half_day_period",
  "half_day_requests.status": "request_status",
  "holiday_change_requests.action": "holiday_change_action",
  "holiday_change_requests.status": "request_status",
  "tasks.status": "task_status",
  "tasks.priority": "task_priority",
  "meetings.status": "meeting_status",
  "announcements.audience": "announcement_audience",
  "complaints.category": "complaint_category",
  "complaints.status": "complaint_status",
  "record_corrections.correction_scope": "correction_scope",
  "record_corrections.source_type": "correction_source_type",
  "attendance_checkin_attempts.attempted_mode": "check_in_mode",
}

function getColumnType(tableName, colName, prop) {
  const format = prop.format || prop.type || "text"
  const key = `${tableName}.${colName}`
  if (COLUMN_ENUM_MAP[key]) return `public.${COLUMN_ENUM_MAP[key]}`
  return TYPE_MAP[format] || format
}

const EXCLUDE_COLUMNS = {
  organizations: new Set([
    "platform_status", "suspended_at", "suspended_by_user_id",
    "suspension_reason", "internal_tags", "internal_note",
  ]),
  memberships: new Set(["address", "blood_group"]),
  locations: new Set(["office_network_checkin_enabled"]),
  attendance_records: new Set([
    "check_in_ip", "check_in_ip_masked", "office_network_id",
    "network_verification_status", "network_verification_message",
    "check_in_user_agent",
  ]),
  billing_plans: new Set([
    "interval_count", "interval_unit",
    "grace_period_seconds", "reminder_before_seconds",
  ]),
}

const TABLE_COMMENTS = {
  app_users: "Application users -- identity records linked to auth.users.",
  organizations: "Top-level tenant record. All data belongs to an organization.",
  locations: "Physical or virtual office locations within an organization.",
  memberships: "Links a user to an organization/location with a role and status.",
  attendance_records: "Daily check-in/check-out records for each membership.",
  leave_requests: "Leave (sick/casual) requests by members.",
  half_day_requests: "Half-day requests (first or second half).",
  office_holidays: "Office-declared holidays (non-working days).",
  holiday_change_requests: "Requests to create, edit, or remove a holiday.",
  tasks: "Assigned tasks with status, priority, and deadline.",
  meetings: "Scheduled meetings for a location.",
  announcements: "Location-scoped announcements.",
  complaints: "Complaints filed by members.",
  record_corrections: "Corrections applied to attendance or other records.",
  notifications: "In-app notifications delivered to members.",
  audit_logs: "Append-only platform audit trail.",
  eod_summaries: "Pre-computed end-of-day summary snapshots.",
}

const BASE_TABLES = [
  "app_users", "organizations", "locations", "memberships",
  "attendance_records", "leave_requests", "half_day_requests",
  "office_holidays", "holiday_change_requests", "tasks",
  "meetings", "announcements", "complaints", "record_corrections",
  "notifications", "audit_logs", "eod_summaries",
]

function needsQuotedDefault(defaultVal) {
  if (defaultVal == null) return false
  if (typeof defaultVal === "number" || typeof defaultVal === "boolean") return false
  const s = String(defaultVal)
  if (s.startsWith("'") || s.startsWith('"')) return false
  if (/^[a-z_][a-z0-9_.()]*$/i.test(s)) return false
  return true
}

function isEnumColumn(tableName, colName) {
  const key = `${tableName}.${colName}`
  return !!COLUMN_ENUM_MAP[key]
}

async function generateInitialSchema() {
  console.log("Fetching schema from production Supabase...")
  const schema = await fetchOpenApiSchema()
  const definitions = schema.definitions || {}

  const lines = []
  lines.push("-- Office Ledger initial schema")
  lines.push("-- Auto-generated from production Supabase introspection on 2026-06-30")
  lines.push("-- Contains base tables, enums, and foreign key constraints.")
  lines.push("-- Functions and indexes are in subsequent migration files.", "")
  lines.push("begin;", "")

  // ============ ENUMS ============
  const enumDefs = {
    system_role: ["superadmin"],
    membership_role: ["employee", "manager"],
    membership_status: ["pending", "active", "rejected", "deactivated"],
    check_in_mode: ["office", "remote"],
    remote_approval_status: ["not_required", "pending", "approved", "rejected"],
    late_review_status: ["not_required", "pending", "excused", "kept_late"],
    missing_checkout_status: ["not_required", "pending", "reviewed"],
    leave_type: ["sick", "casual"],
    request_status: ["pending", "approved", "rejected", "cancelled"],
    half_day_period: ["first_half", "second_half"],
    holiday_change_action: ["create", "edit", "remove"],
    task_status: ["backlog", "todo", "in_progress", "done"],
    task_priority: ["low", "medium", "high", "urgent"],
    meeting_status: ["scheduled", "cancelled"],
    announcement_audience: ["all", "employees", "managers", "department"],
    complaint_category: ["general", "hr", "technical", "office", "other"],
    complaint_status: ["new", "reviewing", "resolved"],
    correction_scope: ["performance_day"],
    correction_source_type: [
      "attendance", "leave", "half_day", "holiday",
      "remote", "late", "missing_checkout", "manual",
    ],
  }

  lines.push("-- ============================================================")
  lines.push("-- ENUMS")
  lines.push("-- ============================================================", "")
  for (const [name, values] of Object.entries(enumDefs)) {
    const quoted = values.map((v) => `'${v}'`).join(", ")
    lines.push(`create type public.${name} as enum (${quoted});`)
  }
  lines.push("")

  // ============ TABLES ============
  lines.push("-- ============================================================")
  lines.push("-- TABLES")
  lines.push("-- ============================================================", "")

  for (const tableName of BASE_TABLES) {
    const comment = TABLE_COMMENTS[tableName] || ""
    const tableDef = definitions[tableName]
    if (!tableDef) {
      console.warn(`WARNING: No definition for "${tableName}", skipping`)
      continue
    }

    const required = new Set(tableDef.required || [])
    const props = tableDef.properties || {}
    const excludeCols = EXCLUDE_COLUMNS[tableName] || new Set()

    lines.push(`-- ${comment}`)
    lines.push(`create table if not exists public.${tableName} (`)

    const colDefs = []
    for (const [colName, prop] of Object.entries(props)) {
      if (excludeCols.has(colName)) continue

      const pgType = getColumnType(tableName, colName, prop)
      let defaultValue = prop.default != null ? prop.default : ""

      // Quote enum defaults (always need quotes in PostgreSQL)
      if (defaultValue && isEnumColumn(tableName, colName)) {
        defaultValue = `'${defaultValue}'`
      } else if (defaultValue && needsQuotedDefault(defaultValue)) {
        // Quote string defaults that are not already SQL expressions
        defaultValue = `'${defaultValue}'`
      }

      const isPK = colName === "id"
      const isNotNull = required.has(colName) && !isPK

      let colDef = `  ${colName} ${pgType}`
      if (isPK) colDef += " primary key"
      if (isNotNull) colDef += " not null"
      if (defaultValue) colDef += ` default ${defaultValue}`

      colDefs.push(colDef)
    }

    lines.push(colDefs.join(",\n"))
    lines.push(");", "")
  }

  // ============ FOREIGN KEY CONSTRAINTS ============
  lines.push("-- ============================================================")
  lines.push("-- FOREIGN KEY CONSTRAINTS")
  lines.push("-- ============================================================", "")

  const fkConstraints = extractFKConstraints(definitions, BASE_TABLES)
  for (const fk of fkConstraints) {
    lines.push(`alter table only public.${fk.table}`)
    lines.push(`  add constraint ${fk.table}_${fk.column}_fkey`)
    lines.push(`  foreign key (${fk.column}) references public.${fk.refTable}(${fk.refColumn})`)
    lines.push(`  on delete ${fk.onDelete};`, "")
  }

  lines.push("commit;")
  lines.push("")
  lines.push("-- ============================================================")
  lines.push("-- INDEXES and FUNCTIONS are in subsequent migration files.")
  lines.push("-- ============================================================")

  return lines.join("\n")
}

function extractFKConstraints(definitions, tableNames) {
  const tableSet = new Set(tableNames)
  const fks = []

  for (const tableName of tableNames) {
    const excludeCols = EXCLUDE_COLUMNS[tableName] || new Set()
    const tableDef = definitions[tableName]
    if (!tableDef?.properties) continue
    for (const [colName, prop] of Object.entries(tableDef.properties)) {
      if (excludeCols.has(colName)) continue
      const desc = prop.description || ""
      const fkMatch = desc.match(/<fk table='(\w+)' column='(\w+)'\/>/)
      if (!fkMatch) continue
      const [_, refTable, refColumn] = fkMatch
      if (!tableSet.has(refTable)) continue
      const isRequired = tableDef.required?.includes(colName)
      fks.push({
        table: tableName,
        column: colName,
        refTable,
        refColumn,
        onDelete: isRequired ? "cascade" : "set null",
      })
    }
  }

  const seen = new Set()
  return fks.filter((fk) => {
    const key = `${fk.table}.${fk.column}->${fk.refTable}.${fk.refColumn}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

const sql = await generateInitialSchema()
writeFileSync("supabase/migrations/202605010000_initial_schema.sql", sql, "utf-8")
console.log("Generated supabase/migrations/202605010000_initial_schema.sql")
