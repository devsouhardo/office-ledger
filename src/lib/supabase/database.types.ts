export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

type Row = Record<string, any>
type Table = { Row: Row; Insert: Row; Update: Row }

export type Database = {
  public: {
    Tables: {
      app_users: Table & { Row: { id: string; auth_user_id: string; full_name: string; email: string; phone: string; system_role: "superadmin" | null; active_membership_id: string | null; created_at: string; updated_at: string } }
      organizations: Table & { Row: { id: string; name: string; billing_email: string; is_active: boolean; created_by_user_id: string | null; created_at: string; updated_at: string } }
      locations: Table & { Row: { id: string; organization_id: string; name: string; address: string; timezone: string; office_start_time: string; office_end_time: string; weekend_days: number[]; late_threshold_minutes: number; require_late_reason: boolean; remote_work_allowed: boolean; remote_days_per_week: number; require_remote_approval: boolean; require_remote_reason: boolean; paid_sick_leaves_per_year: number; paid_casual_leaves_per_year: number; invite_code: string; is_active: boolean; scheduled_breaks: Json; created_at: string; updated_at: string } }
      memberships: Table & { Row: { id: string; user_id: string; organization_id: string; location_id: string; employee_id: string | null; department: string | null; designation: string | null; joining_date: string | null; role: "employee" | "manager"; is_owner: boolean; status: "pending" | "active" | "rejected" | "deactivated"; invite_code_used: string | null; approved_by_membership_id: string | null; approved_at: string | null; rejected_by_membership_id: string | null; rejected_at: string | null; rejection_note: string | null; deactivated_by_membership_id: string | null; deactivated_at: string | null; deactivation_note: string | null; created_at: string; updated_at: string } }
      attendance_records: Table
      leave_requests: Table
      half_day_requests: Table
      office_holidays: Table
      holiday_change_requests: Table
      tasks: Table
      meetings: Table
      announcements: Table
      complaints: Table
      record_corrections: Table
      notifications: Table
      audit_logs: Table
      eod_summaries: Table
    }
    Views: Record<string, never>
    Functions: {
      get_member_day_status: { Args: { p_location_id: string; p_start_date: string; p_end_date: string; p_segment?: string }; Returns: Row[] }
      get_performance_index: { Args: { p_location_id: string; p_start_date: string; p_end_date: string; p_segment?: string }; Returns: Row[] }
      build_eod_snapshot: { Args: { p_location_id: string; p_summary_date: string }; Returns: Json }
      get_eod_summary: { Args: { p_location_id: string; p_summary_date: string }; Returns: Row[] }
      upsert_eod_manager_note: { Args: { p_location_id: string; p_summary_date: string; p_manager_note: string }; Returns: Row[] }
    }
    Enums: {
      system_role: "superadmin"
      membership_role: "employee" | "manager"
      membership_status: "pending" | "active" | "rejected" | "deactivated"
      check_in_mode: "office" | "remote"
      remote_approval_status: "not_required" | "pending" | "approved" | "rejected"
      late_review_status: "not_required" | "pending" | "excused" | "kept_late"
      missing_checkout_status: "not_required" | "pending" | "reviewed"
      leave_type: "sick" | "casual"
      request_status: "pending" | "approved" | "rejected" | "cancelled"
      half_day_period: "first_half" | "second_half"
      holiday_change_action: "create" | "edit" | "remove"
      task_status: "backlog" | "todo" | "in_progress" | "done"
      task_priority: "low" | "medium" | "high" | "urgent"
      meeting_status: "scheduled" | "cancelled"
      announcement_audience: "all" | "employees" | "managers" | "department"
      complaint_category: "general" | "hr" | "technical" | "office" | "other"
      complaint_status: "new" | "reviewing" | "resolved"
      correction_scope: "performance_day"
      correction_source_type: "attendance" | "leave" | "half_day" | "holiday" | "remote" | "late" | "missing_checkout" | "manual"
    }
    CompositeTypes: Record<string, never>
  }
}
