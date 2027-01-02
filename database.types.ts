export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "12.2.3"
  }
  public: {
    Tables: {
      calendar_events: {
        Row: {
          activity_name: string | null
          approval_status: string
          child_id: string | null
          created_at: string | null
          decided_at: string | null
          decided_by: string | null
          end_time: string
          event_type: string | null
          id: string
          location: string | null
          notes: string | null
          start_time: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          activity_name?: string | null
          approval_status?: string
          child_id?: string | null
          created_at?: string | null
          decided_at?: string | null
          decided_by?: string | null
          end_time: string
          event_type?: string | null
          id?: string
          location?: string | null
          notes?: string | null
          start_time: string
          user_id?: string | null
        }
        Update: {
          activity_name?: string | null
          approval_status?: string
          child_id?: string | null
          created_at?: string | null
          decided_at?: string | null
          decided_by?: string | null
          end_time?: string
          event_type?: string | null
          id?: string
          location?: string | null
          notes?: string | null
          start_time?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "calendar_events_child_id_fkey"
            columns: ["child_id"]
            isOneToOne: false
            referencedRelation: "children"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "calendar_events_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "users_with_profiles"
            referencedColumns: ["auth_id"]
          },
          {
            foreignKeyName: "calendar_events_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users_with_profiles"
            referencedColumns: ["auth_id"]
          },
        ]
      }
      child_guardian_invites: {
        Row: {
          child_id: string
          created_at: string
          email: string
          id: string
          invited_by: string
          invited_user_id: string
          responded_at: string | null
          role: string
          status: string
        }
        ComputedFields: never
        Insert: {
          child_id: string
          created_at?: string
          email: string
          id?: string
          invited_by: string
          invited_user_id: string
          responded_at?: string | null
          role?: string
          status?: string
        }
        Update: {
          child_id?: string
          created_at?: string
          email?: string
          id?: string
          invited_by?: string
          invited_user_id?: string
          responded_at?: string | null
          role?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "child_guardian_invites_child_id_fkey"
            columns: ["child_id"]
            isOneToOne: false
            referencedRelation: "children"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "child_guardian_invites_invited_by_fkey"
            columns: ["invited_by"]
            isOneToOne: false
            referencedRelation: "users_with_profiles"
            referencedColumns: ["auth_id"]
          },
          {
            foreignKeyName: "child_guardian_invites_invited_user_id_fkey"
            columns: ["invited_user_id"]
            isOneToOne: false
            referencedRelation: "users_with_profiles"
            referencedColumns: ["auth_id"]
          },
        ]
      }
      calendar_links: {
        Row: {
          created_at: string
          language: string
          timezone: string
          token: string
          user_id: string
        }
        ComputedFields: never
        Insert: never
        Update: never
        Relationships: []
      }
      account_onboarding: {
        Row: {
          completed_at: string
          country: string | null
          exempt: boolean
          user_id: string
        }
        ComputedFields: never
        Insert: never
        Update: never
        Relationships: []
      }
      invite_codes: {
        Row: {
          child_ids: string[]
          code: string
          created_at: string
          created_by: string
          expires_at: string
          revoked_at: string | null
          role: string
          used_at: string | null
          used_by: string | null
        }
        ComputedFields: never
        Insert: {
          child_ids: string[]
          code: string
          created_at?: string
          created_by: string
          expires_at?: string
          revoked_at?: string | null
          role?: string
          used_at?: string | null
          used_by?: string | null
        }
        Update: {
          child_ids?: string[]
          code?: string
          created_at?: string
          created_by?: string
          expires_at?: string
          revoked_at?: string | null
          role?: string
          used_at?: string | null
          used_by?: string | null
        }
        Relationships: []
      }
      calm_pushes: {
        Row: {
          id: string
          user_id: string
          created_at: string
        }
        ComputedFields: never
        Insert: never
        Update: never
        Relationships: []
      }
      care_requests: {
        Row: {
          accepted_by: string | null
          answered_at: string | null
          child_ids: string[]
          child_names: string
          conversation_id: string
          created_at: string
          days: Json
          declined_by: string[]
          id: string
          note: string | null
          requested_by: string
          status: string
        }
        ComputedFields: never
        Insert: never
        Update: never
        Relationships: []
      }
      change_log: {
        Row: {
          action: string
          approved_by: string | null
          child_id: string
          created_at: string
          details: Json
          id: string
          kind: string
          subject: string
          user_id: string
          visible_to: string[] | null
        }
        ComputedFields: never
        Insert: never
        Update: never
        Relationships: []
      }
      children: {
        Row: {
          avatar_url: string | null
          color: string | null
          created_at: string | null
          created_by: string | null
          currency: string | null
          date_of_birth: string | null
          id: string
          name: string
          packing_list: string[]
          packing_once: Json
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          color?: string | null
          created_at?: string | null
          created_by?: string | null
          currency?: string | null
          date_of_birth?: string | null
          id?: string
          name: string
          packing_list?: string[]
          packing_once?: Json
        }
        Update: {
          avatar_url?: string | null
          color?: string | null
          created_at?: string | null
          created_by?: string | null
          currency?: string | null
          date_of_birth?: string | null
          id?: string
          name?: string
          packing_list?: string[]
          packing_once?: Json
        }
        Relationships: [
          {
            foreignKeyName: "children_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users_with_profiles"
            referencedColumns: ["auth_id"]
          },
        ]
      }
      contacts: {
        Row: {
          address: string | null
          child_id: string
          created_at: string
          created_by: string | null
          email: string | null
          id: string
          name: string
          notes: string | null
          phone_number: string | null
          role: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          child_id: string
          created_at?: string
          created_by?: string | null
          email?: string | null
          id?: string
          name: string
          notes?: string | null
          phone_number?: string | null
          role?: string | null
          updated_at?: string
        }
        Update: {
          address?: string | null
          child_id?: string
          created_at?: string
          created_by?: string | null
          email?: string | null
          id?: string
          name?: string
          notes?: string | null
          phone_number?: string | null
          role?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "contacts_child_id_fkey"
            columns: ["child_id"]
            isOneToOne: false
            referencedRelation: "children"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contacts_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users_with_profiles"
            referencedColumns: ["auth_id"]
          },
        ]
      }
      content_reports: {
        Row: {
          attachment_type: string | null
          attachment_url: string | null
          conversation_id: string | null
          created_at: string
          details: string | null
          id: string
          message_content: string | null
          message_id: string | null
          message_sent_at: string | null
          reason: string
          reported_user_id: string | null
          reported_user_name: string | null
          reporter_id: string | null
          reviewed_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          attachment_type?: string | null
          attachment_url?: string | null
          conversation_id?: string | null
          created_at?: string
          details?: string | null
          id?: string
          message_content?: string | null
          message_id?: string | null
          message_sent_at?: string | null
          reason: string
          reported_user_id?: string | null
          reported_user_name?: string | null
          reporter_id?: string | null
          reviewed_at?: string | null
          status?: string
        }
        Update: {
          attachment_type?: string | null
          attachment_url?: string | null
          conversation_id?: string | null
          created_at?: string
          details?: string | null
          id?: string
          message_content?: string | null
          message_id?: string | null
          message_sent_at?: string | null
          reason?: string
          reported_user_id?: string | null
          reported_user_name?: string | null
          reporter_id?: string | null
          reviewed_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "content_reports_reported_user_id_fkey"
            columns: ["reported_user_id"]
            isOneToOne: false
            referencedRelation: "users_with_profiles"
            referencedColumns: ["auth_id"]
          },
          {
            foreignKeyName: "content_reports_reporter_id_fkey"
            columns: ["reporter_id"]
            isOneToOne: false
            referencedRelation: "users_with_profiles"
            referencedColumns: ["auth_id"]
          },
        ]
      }
      conversation_participants: {
        Row: {
          cleared_at: string | null
          conversation_id: string
          id: string
          joined_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          cleared_at?: string | null
          conversation_id: string
          id?: string
          joined_at?: string | null
          user_id: string
        }
        Update: {
          cleared_at?: string | null
          conversation_id?: string
          id?: string
          joined_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "conversation_participants_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversation_participants_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users_with_profiles"
            referencedColumns: ["auth_id"]
          },
        ]
      }
      conversations: {
        Row: {
          admin_ids: string[]
          avatar_path: string | null
          created_at: string | null
          created_by: string
          departures: NonNullable<Json>
          id: string
          participant_ids: string[]
          theme: string | null
          title: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          admin_ids?: string[]
          avatar_path?: string | null
          created_at?: string | null
          created_by: string
          departures?: NonNullable<Json>
          id?: string
          participant_ids: string[]
          theme?: string | null
          title?: string | null
          updated_at?: string | null
        }
        Update: {
          admin_ids?: string[]
          avatar_path?: string | null
          created_at?: string | null
          created_by?: string
          departures?: NonNullable<Json>
          id?: string
          participant_ids?: string[]
          theme?: string | null
          title?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "conversations_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users_with_profiles"
            referencedColumns: ["auth_id"]
          },
        ]
      }
      custody_override_requests: {
        Row: {
          assigned_label: string | null
          assigned_user_id: string | null
          child_id: string
          created_at: string
          date: string
          end_time: string | null
          id: string
          is_removal: boolean
          last_reminded_at: string | null
          note: string | null
          requested_by: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          start_time: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          assigned_label?: string | null
          assigned_user_id?: string | null
          child_id: string
          created_at?: string
          date: string
          end_time?: string | null
          id?: string
          is_removal?: boolean
          last_reminded_at?: string | null
          note?: string | null
          requested_by?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          start_time?: string | null
          status?: string
        }
        Update: {
          assigned_label?: string | null
          assigned_user_id?: string | null
          child_id?: string
          created_at?: string
          date?: string
          end_time?: string | null
          id?: string
          is_removal?: boolean
          last_reminded_at?: string | null
          note?: string | null
          requested_by?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          start_time?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "custody_override_requests_assigned_user_id_fkey"
            columns: ["assigned_user_id"]
            isOneToOne: false
            referencedRelation: "users_with_profiles"
            referencedColumns: ["auth_id"]
          },
          {
            foreignKeyName: "custody_override_requests_child_id_fkey"
            columns: ["child_id"]
            isOneToOne: false
            referencedRelation: "children"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "custody_override_requests_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "users_with_profiles"
            referencedColumns: ["auth_id"]
          },
          {
            foreignKeyName: "custody_override_requests_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "users_with_profiles"
            referencedColumns: ["auth_id"]
          },
        ]
      }
      custody_overrides: {
        Row: {
          assigned_label: string | null
          assigned_user_id: string | null
          child_id: string
          created_at: string
          created_by: string | null
          date: string
          end_time: string | null
          id: string
          note: string | null
          start_time: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assigned_label?: string | null
          assigned_user_id?: string | null
          child_id: string
          created_at?: string
          created_by?: string | null
          date: string
          end_time?: string | null
          id?: string
          note?: string | null
          start_time?: string | null
          updated_at?: string
        }
        Update: {
          assigned_label?: string | null
          assigned_user_id?: string | null
          child_id?: string
          created_at?: string
          created_by?: string | null
          date?: string
          end_time?: string | null
          id?: string
          note?: string | null
          start_time?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "custody_overrides_assigned_user_id_fkey"
            columns: ["assigned_user_id"]
            isOneToOne: false
            referencedRelation: "users_with_profiles"
            referencedColumns: ["auth_id"]
          },
          {
            foreignKeyName: "custody_overrides_child_id_fkey"
            columns: ["child_id"]
            isOneToOne: false
            referencedRelation: "children"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "custody_overrides_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users_with_profiles"
            referencedColumns: ["auth_id"]
          },
        ]
      }
      custody_schedule_change_requests: {
        Row: {
          child_id: string
          created_at: string
          id: string
          proposed_schedules: NonNullable<Json>
          requested_by: string | null
          reviewed_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          child_id: string
          created_at?: string
          id?: string
          proposed_schedules?: NonNullable<Json>
          requested_by?: string | null
          reviewed_at?: string | null
          status?: string
        }
        Update: {
          child_id?: string
          created_at?: string
          id?: string
          proposed_schedules?: NonNullable<Json>
          requested_by?: string | null
          reviewed_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "custody_schedule_change_requests_child_id_fkey"
            columns: ["child_id"]
            isOneToOne: false
            referencedRelation: "children"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "custody_schedule_change_requests_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "users_with_profiles"
            referencedColumns: ["auth_id"]
          },
        ]
      }
      custody_schedules: {
        Row: {
          child_id: string
          color: string
          created_at: string | null
          day_time_ranges: NonNullable<Json>
          days_of_week: number[]
          id: string
          updated_at: string | null
          user_id: string
          week_pattern: string
        }
        ComputedFields: never
        Insert: {
          child_id: string
          color?: string
          created_at?: string | null
          day_time_ranges?: NonNullable<Json>
          days_of_week?: number[]
          id?: string
          updated_at?: string | null
          user_id: string
          week_pattern?: string
        }
        Update: {
          child_id?: string
          color?: string
          created_at?: string | null
          day_time_ranges?: NonNullable<Json>
          days_of_week?: number[]
          id?: string
          updated_at?: string | null
          user_id?: string
          week_pattern?: string
        }
        Relationships: [
          {
            foreignKeyName: "custody_schedules_child_id_fkey"
            columns: ["child_id"]
            isOneToOne: false
            referencedRelation: "children"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "custody_schedules_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users_with_profiles"
            referencedColumns: ["auth_id"]
          },
        ]
      }
      data_migrations: {
        Row: {
          applied_at: string
          name: string
        }
        ComputedFields: never
        Insert: {
          applied_at?: string
          name: string
        }
        Update: {
          applied_at?: string
          name?: string
        }
        Relationships: []
      }
      event_invites: {
        Row: {
          answer_by: string | null
          closed_at: string | null
          created_at: string
          created_by: string | null
          event_id: string
          id: string
          timezone: string
          token: string
        }
        ComputedFields: never
        Insert: never
        Update: { answer_by?: string | null; closed_at?: string | null }
        Relationships: [
          {
            foreignKeyName: "event_invites_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: true
            referencedRelation: "calendar_events"
            referencedColumns: ["id"]
          },
        ]
      }
      event_answers: {
        Row: {
          changes: number
          coming: boolean
          created_at: string
          guests: Json
          id: string
          invite_id: string
          secret: string
        }
        ComputedFields: never
        Insert: never
        Update: never
        Relationships: [
          {
            foreignKeyName: "event_answers_invite_id_fkey"
            columns: ["invite_id"]
            isOneToOne: false
            referencedRelation: "event_invites"
            referencedColumns: ["id"]
          },
        ]
      }
      event_reminders: {
        Row: {
          activity_id: string | null
          created_at: string
          event_id: string | null
          id: string
          minutes_before: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          activity_id?: string | null
          created_at?: string
          event_id?: string | null
          id?: string
          minutes_before: number
          user_id: string
        }
        Update: {
          activity_id?: string | null
          created_at?: string
          event_id?: string | null
          id?: string
          minutes_before?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_reminders_activity_id_fkey"
            columns: ["activity_id"]
            isOneToOne: false
            referencedRelation: "recurring_activities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_reminders_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "calendar_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_reminders_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users_with_profiles"
            referencedColumns: ["auth_id"]
          },
        ]
      }
      expense_settlements: {
        Row: {
          amount: number
          answered_at: string | null
          child_id: string | null
          child_ids: string[] | null
          child_parts: Json | null
          conversation_id: string | null
          created_at: string
          created_by: string
          currency: string | null
          date: string
          expense_ids: string[] | null
          from_user_id: string
          id: string
          note: string | null
          request_id: string | null
          status: string
          swish_number: string | null
          to_user_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          answered_at?: string | null
          child_id?: string | null
          child_ids?: string[] | null
          child_parts?: Json | null
          conversation_id?: string | null
          created_at?: string
          created_by: string
          currency?: string | null
          date?: string
          expense_ids?: string[] | null
          from_user_id: string
          id?: string
          note?: string | null
          request_id?: string | null
          status?: string
          swish_number?: string | null
          to_user_id: string
        }
        Update: {
          amount?: number
          answered_at?: string | null
          child_id?: string | null
          child_ids?: string[] | null
          child_parts?: Json | null
          conversation_id?: string | null
          created_at?: string
          created_by?: string
          currency?: string | null
          date?: string
          expense_ids?: string[] | null
          from_user_id?: string
          id?: string
          note?: string | null
          request_id?: string | null
          status?: string
          swish_number?: string | null
          to_user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "expense_settlements_child_id_fkey"
            columns: ["child_id"]
            isOneToOne: false
            referencedRelation: "children"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expense_settlements_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users_with_profiles"
            referencedColumns: ["auth_id"]
          },
          {
            foreignKeyName: "expense_settlements_from_user_id_fkey"
            columns: ["from_user_id"]
            isOneToOne: false
            referencedRelation: "users_with_profiles"
            referencedColumns: ["auth_id"]
          },
          {
            foreignKeyName: "expense_settlements_to_user_id_fkey"
            columns: ["to_user_id"]
            isOneToOne: false
            referencedRelation: "users_with_profiles"
            referencedColumns: ["auth_id"]
          },
        ]
      }
      expenses: {
        Row: {
          amount: number
          category: string
          child_id: string | null
          /** Only when it is not about a child. */
          currency: string | null
          /** Filled in by the database, from shared_costs.sql. */
          own_user_id: string | null
          created_at: string | null
          date: string
          description: string
          id: string
          outside_amount: number
          paid: boolean | null
          paid_confirmed_by: string | null
          payer: string
          payer_user_id: string | null
          receipt_url: string | null
          recurring_expense_id: string | null
          recurring_period: string | null
          share_weights: Json | null
          shared_with: string[] | null
          updated_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          category?: string
          child_id?: string | null
          currency?: string | null
          created_at?: string | null
          date: string
          description: string
          id?: string
          outside_amount?: number
          paid?: boolean | null
          paid_confirmed_by?: string | null
          payer: string
          payer_user_id?: string | null
          receipt_url?: string | null
          recurring_expense_id?: string | null
          recurring_period?: string | null
          share_weights?: Json | null
          shared_with?: string[] | null
          updated_at?: string | null
          user_id: string
        }
        Update: {
          amount?: number
          category?: string
          child_id?: string | null
          currency?: string | null
          created_at?: string | null
          date?: string
          description?: string
          id?: string
          outside_amount?: number
          paid?: boolean | null
          paid_confirmed_by?: string | null
          payer?: string
          payer_user_id?: string | null
          receipt_url?: string | null
          recurring_expense_id?: string | null
          recurring_period?: string | null
          share_weights?: Json | null
          shared_with?: string[] | null
          updated_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "expenses_child_id_fkey"
            columns: ["child_id"]
            isOneToOne: false
            referencedRelation: "children"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expenses_payer_user_id_fkey"
            columns: ["payer_user_id"]
            isOneToOne: false
            referencedRelation: "users_with_profiles"
            referencedColumns: ["auth_id"]
          },
          {
            foreignKeyName: "expenses_recurring_expense_id_fkey"
            columns: ["recurring_expense_id"]
            isOneToOne: false
            referencedRelation: "recurring_expenses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expenses_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users_with_profiles"
            referencedColumns: ["auth_id"]
          },
        ]
      }
      family_subscriptions: {
        Row: {
          entitlement: string
          expires_at: string | null
          original_transaction_id: string | null
          plan: string
          product_id: string | null
          source: string
          status: string
          store: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          entitlement?: string
          expires_at?: string | null
          original_transaction_id?: string | null
          plan?: string
          product_id?: string | null
          source?: string
          status?: string
          store?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          entitlement?: string
          expires_at?: string | null
          original_transaction_id?: string | null
          plan?: string
          product_id?: string | null
          source?: string
          status?: string
          store?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "family_subscriptions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "users_with_profiles"
            referencedColumns: ["auth_id"]
          },
        ]
      }
      friendships: {
        Row: {
          created_at: string | null
          friend_id: string
          id: string
          status: string
          updated_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          friend_id: string
          id?: string
          status?: string
          updated_at?: string | null
          user_id: string
        }
        Update: {
          created_at?: string | null
          friend_id?: string
          id?: string
          status?: string
          updated_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "friendships_friend_id_fkey"
            columns: ["friend_id"]
            isOneToOne: false
            referencedRelation: "users_with_profiles"
            referencedColumns: ["auth_id"]
          },
          {
            foreignKeyName: "friendships_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users_with_profiles"
            referencedColumns: ["auth_id"]
          },
        ]
      }
      handover_notes: {
        Row: {
          child_id: string
          day: string
          from_user: string
          id: string
          items: string[]
          note: string | null
          seen_at: string | null
          seen_by: string | null
          sent_at: string
          to_users: string[]
        }
        ComputedFields: never
        Insert: {
          child_id: string
          day: string
          from_user: string
          id?: string
          items?: string[]
          note?: string | null
          seen_at?: string | null
          seen_by?: string | null
          sent_at?: string
          to_users: string[]
        }
        Update: {
          child_id?: string
          day?: string
          from_user?: string
          id?: string
          items?: string[]
          note?: string | null
          seen_at?: string | null
          seen_by?: string | null
          sent_at?: string
          to_users?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "handover_notes_child_id_fkey"
            columns: ["child_id"]
            isOneToOne: false
            referencedRelation: "children"
            referencedColumns: ["id"]
          },
        ]
      }
      messages: {
        Row: {
          attachment_name: string | null
          attachment_type: string | null
          attachment_url: string | null
          care_request_id: string | null
          content: string
          conversation_id: string | null
          created_at: string | null
          deleted_at: string | null
          id: string
          list_id: string | null
          payment_id: string | null
          pinned_at: string | null
          pinned_by: string | null
          poll_id: string | null
          reactions: NonNullable<Json>
          read: boolean | null
          receiver_id: string | null
          reply_to_id: string | null
          sender_id: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          attachment_name?: string | null
          attachment_type?: string | null
          attachment_url?: string | null
          care_request_id?: string | null
          content?: string
          conversation_id?: string | null
          created_at?: string | null
          deleted_at?: string | null
          id?: string
          list_id?: string | null
          payment_id?: string | null
          pinned_at?: string | null
          pinned_by?: string | null
          poll_id?: string | null
          reactions?: NonNullable<Json>
          read?: boolean | null
          receiver_id?: string | null
          reply_to_id?: string | null
          sender_id: string
          updated_at?: string | null
        }
        Update: {
          attachment_name?: string | null
          attachment_type?: string | null
          attachment_url?: string | null
          care_request_id?: string | null
          content?: string
          conversation_id?: string | null
          created_at?: string | null
          deleted_at?: string | null
          id?: string
          list_id?: string | null
          payment_id?: string | null
          pinned_at?: string | null
          pinned_by?: string | null
          poll_id?: string | null
          reactions?: NonNullable<Json>
          read?: boolean | null
          receiver_id?: string | null
          reply_to_id?: string | null
          sender_id?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_reply_to_id_fkey"
            columns: ["reply_to_id"]
            isOneToOne: false
            referencedRelation: "conversation_list"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_reply_to_id_fkey"
            columns: ["reply_to_id"]
            isOneToOne: false
            referencedRelation: "messages"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_preferences: {
        Row: {
          custody_days_require_approval: boolean
          custody_schedules_require_approval: boolean
          muted: string[]
          calm_at: string | null
          calm_timezone: string | null
          activities_require_approval: boolean
          event_alerts_enabled: boolean
          push_enabled: boolean
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          custody_days_require_approval?: boolean
          custody_schedules_require_approval?: boolean
          muted?: string[]
          calm_at?: string | null
          calm_timezone?: string | null
          activities_require_approval?: boolean
          event_alerts_enabled?: boolean
          push_enabled?: boolean
          updated_at?: string
          user_id: string
        }
        Update: {
          custody_days_require_approval?: boolean
          custody_schedules_require_approval?: boolean
          muted?: string[]
          calm_at?: string | null
          calm_timezone?: string | null
          activities_require_approval?: boolean
          event_alerts_enabled?: boolean
          push_enabled?: boolean
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_preferences_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "users_with_profiles"
            referencedColumns: ["auth_id"]
          },
        ]
      }
      poll_votes: {
        Row: {
          choices: number[]
          poll_id: string
          user_id: string
          voted_at: string
        }
        ComputedFields: never
        Insert: never
        Update: never
        Relationships: [
          {
            foreignKeyName: "poll_votes_poll_id_fkey"
            columns: ["poll_id"]
            isOneToOne: false
            referencedRelation: "polls"
            referencedColumns: ["id"]
          },
        ]
      }
      polls: {
        Row: {
          closed_at: string | null
          conversation_id: string
          created_at: string
          created_by: string | null
          id: string
          multiple: boolean
          options: string[]
          question: string
        }
        ComputedFields: never
        Insert: never
        Update: never
        Relationships: []
      }
      push_tokens: {
        Row: {
          created_at: string
          id: string
          language: string
          platform: string
          token: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          language?: string
          platform: string
          token: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          language?: string
          platform?: string
          token?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "push_tokens_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users_with_profiles"
            referencedColumns: ["auth_id"]
          },
        ]
      }
      recurring_activities: {
        Row: {
          activity_name: string
          activity_type: string | null
          approval_status: string
          child_id: string | null
          color: string | null
          created_at: string | null
          days_of_week: number[]
          decided_at: string | null
          decided_by: string | null
          end_time: string
          id: string
          is_active: boolean | null
          location: string | null
          notes: string | null
          /** Set by the database, on what is for no child. */
          own_user_id: string | null
          recurrence: string
          recurrence_start: string | null
          start_time: string
          updated_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          activity_name: string
          activity_type?: string | null
          approval_status?: string
          child_id?: string | null
          color?: string | null
          created_at?: string | null
          days_of_week: number[]
          decided_at?: string | null
          decided_by?: string | null
          end_time: string
          id?: string
          is_active?: boolean | null
          location?: string | null
          notes?: string | null
          recurrence?: string
          recurrence_start?: string | null
          start_time: string
          updated_at?: string | null
          user_id: string
        }
        Update: {
          activity_name?: string
          activity_type?: string | null
          approval_status?: string
          child_id?: string | null
          color?: string | null
          created_at?: string | null
          days_of_week?: number[]
          decided_at?: string | null
          decided_by?: string | null
          end_time?: string
          id?: string
          is_active?: boolean | null
          location?: string | null
          notes?: string | null
          recurrence?: string
          recurrence_start?: string | null
          start_time?: string
          updated_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "recurring_activities_child_id_fkey"
            columns: ["child_id"]
            isOneToOne: false
            referencedRelation: "children"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recurring_activities_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "users_with_profiles"
            referencedColumns: ["auth_id"]
          },
          {
            foreignKeyName: "recurring_activities_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users_with_profiles"
            referencedColumns: ["auth_id"]
          },
        ]
      }
      recurring_activity_exceptions: {
        Row: {
          activity_id: string
          activity_name: string | null
          created_at: string
          end_time: string | null
          id: string
          is_cancelled: boolean
          location: string | null
          notes: string | null
          occurrence_date: string
          start_time: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          activity_id: string
          activity_name?: string | null
          created_at?: string
          end_time?: string | null
          id?: string
          is_cancelled?: boolean
          location?: string | null
          notes?: string | null
          occurrence_date: string
          start_time?: string | null
          user_id: string
        }
        Update: {
          activity_id?: string
          activity_name?: string | null
          created_at?: string
          end_time?: string | null
          id?: string
          is_cancelled?: boolean
          location?: string | null
          notes?: string | null
          occurrence_date?: string
          start_time?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "recurring_activity_exceptions_activity_id_fkey"
            columns: ["activity_id"]
            isOneToOne: false
            referencedRelation: "recurring_activities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recurring_activity_exceptions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users_with_profiles"
            referencedColumns: ["auth_id"]
          },
        ]
      }
      recurring_expenses: {
        Row: {
          added_until: string | null
          interval_count: number
          interval_unit: string
          amount: number
          category: string
          child_id: string | null
          /** Only when it is not about a child. */
          currency: string | null
          /** Filled in by the database, from shared_costs.sql. */
          own_user_id: string | null
          created_at: string
          day_of_month: number
          description: string
          id: string
          is_active: boolean
          payer: string
          share_weights: Json | null
          shared_with: string[] | null
          payer_user_id: string | null
          start_date: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          added_until?: string | null
          interval_count?: number
          interval_unit?: string
          amount: number
          category?: string
          child_id?: string | null
          currency?: string | null
          created_at?: string
          day_of_month?: number
          description: string
          id?: string
          is_active?: boolean
          payer: string
          payer_user_id?: string | null
          share_weights?: Json | null
          shared_with?: string[] | null
          start_date?: string
          user_id: string
        }
        Update: {
          added_until?: string | null
          interval_count?: number
          interval_unit?: string
          amount?: number
          category?: string
          child_id?: string | null
          currency?: string | null
          created_at?: string
          day_of_month?: number
          description?: string
          id?: string
          is_active?: boolean
          payer?: string
          payer_user_id?: string | null
          share_weights?: Json | null
          shared_with?: string[] | null
          start_date?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "recurring_expenses_child_id_fkey"
            columns: ["child_id"]
            isOneToOne: false
            referencedRelation: "children"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recurring_expenses_payer_user_id_fkey"
            columns: ["payer_user_id"]
            isOneToOne: false
            referencedRelation: "users_with_profiles"
            referencedColumns: ["auth_id"]
          },
          {
            foreignKeyName: "recurring_expenses_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users_with_profiles"
            referencedColumns: ["auth_id"]
          },
        ]
      }
      request_reminders: {
        Row: {
          child_id: string | null
          kind: string
          request_id: string
          sent_at: string
          sent_by: string
        }
        ComputedFields: never
        Insert: {
          child_id?: string | null
          kind: string
          request_id: string
          sent_at?: string
          sent_by: string
        }
        Update: {
          child_id?: string | null
          kind?: string
          request_id?: string
          sent_at?: string
          sent_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "request_reminders_child_id_fkey"
            columns: ["child_id"]
            isOneToOne: false
            referencedRelation: "children"
            referencedColumns: ["id"]
          },
        ]
      }
      shared_list_items: {
        Row: {
          created_at: string
          created_by: string | null
          done: boolean
          done_at: string | null
          done_by: string | null
          id: string
          list_id: string
          title: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          list_id: string
          title: string
        }
        Update: {
          done?: boolean
          title?: string
        }
        Relationships: []
      }
      shared_list_members: {
        Row: {
          list_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: never
        Update: never
        Relationships: []
      }
      shared_lists: {
        Row: {
          created_at: string
          created_by: string | null
          done: boolean
          done_by: string | null
          due_date: string
          id: string
          notes: string | null
          start_date: string
          title: string
        }
        ComputedFields: never
        Insert: never
        Update: never
        Relationships: []
      }
      todos: {
        Row: {
          child_id: string | null
          created_at: string
          created_by: string | null
          due_date: string
          id: string
          notes: string | null
          start_date: string
          status: string
          status_at: string | null
          status_by: string | null
          title: string
          user_id: string | null
          visible_to: string[] | null
        }
        ComputedFields: never
        Insert: {
          child_id?: string | null
          created_at?: string
          created_by?: string | null
          due_date: string
          id?: string
          notes?: string | null
          start_date: string
          status?: string
          status_at?: string | null
          status_by?: string | null
          title: string
          user_id?: string | null
          visible_to?: string[] | null
        }
        Update: {
          child_id?: string | null
          created_at?: string
          created_by?: string | null
          due_date?: string
          id?: string
          notes?: string | null
          start_date?: string
          status?: string
          status_at?: string | null
          status_by?: string | null
          title?: string
          user_id?: string | null
          visible_to?: string[] | null
        }
        Relationships: [
          {
            foreignKeyName: "todos_child_id_fkey"
            columns: ["child_id"]
            isOneToOne: false
            referencedRelation: "children"
            referencedColumns: ["id"]
          },
        ]
      }
      user_blocks: {
        Row: {
          blocked_id: string
          blocker_id: string
          created_at: string
        }
        ComputedFields: never
        Insert: {
          blocked_id: string
          blocker_id: string
          created_at?: string
        }
        Update: {
          blocked_id?: string
          blocker_id?: string
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_blocks_blocked_id_fkey"
            columns: ["blocked_id"]
            isOneToOne: false
            referencedRelation: "users_with_profiles"
            referencedColumns: ["auth_id"]
          },
          {
            foreignKeyName: "user_blocks_blocker_id_fkey"
            columns: ["blocker_id"]
            isOneToOne: false
            referencedRelation: "users_with_profiles"
            referencedColumns: ["auth_id"]
          },
        ]
      }
      user_children: {
        Row: {
          child_id: string
          created_at: string | null
          id: string
          role: string
          user_id: string
          without_schedule: boolean
        }
        ComputedFields: never
        Insert: {
          child_id: string
          created_at?: string | null
          id?: string
          role?: string
          user_id: string
          without_schedule?: boolean
        }
        Update: {
          child_id?: string
          created_at?: string | null
          id?: string
          role?: string
          user_id?: string
          without_schedule?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "user_children_child_id_fkey"
            columns: ["child_id"]
            isOneToOne: false
            referencedRelation: "children"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_children_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users_with_profiles"
            referencedColumns: ["auth_id"]
          },
        ]
      }
      user_profiles: {
        Row: {
          age: number
          avatar_url: string | null
          birth_date: string
          color: string | null
          created_at: string | null
          display_name: string
          email: string
          first_name: string
          id: string
          is_online: boolean | null
          is_searchable: boolean | null
          last_name: string
          last_seen: string | null
          phone_number: string | null
          updated_at: string | null
          user_id: string
          username: string
          username_updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          age: number
          avatar_url?: string | null
          birth_date: string
          color?: string | null
          created_at?: string | null
          display_name: string
          email: string
          first_name: string
          id?: string
          is_online?: boolean | null
          is_searchable?: boolean | null
          last_name: string
          last_seen?: string | null
          phone_number?: string | null
          updated_at?: string | null
          user_id: string
          username: string
          username_updated_at?: string | null
        }
        Update: {
          age?: number
          avatar_url?: string | null
          birth_date?: string
          color?: string | null
          created_at?: string | null
          display_name?: string
          email?: string
          first_name?: string
          id?: string
          is_online?: boolean | null
          is_searchable?: boolean | null
          last_name?: string
          last_seen?: string | null
          phone_number?: string | null
          updated_at?: string | null
          user_id?: string
          username?: string
          username_updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "user_profiles_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "users_with_profiles"
            referencedColumns: ["auth_id"]
          },
        ]
      }
    }
    Views: {
      child_guardians: {
        Row: {
          child_id: string | null
          created_at: string | null
          guardian_name: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          child_id?: string | null
          created_at?: string | null
          guardian_name?: never
          user_id?: string | null
        }
        Update: {
          child_id?: string | null
          created_at?: string | null
          guardian_name?: never
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "user_children_child_id_fkey"
            columns: ["child_id"]
            isOneToOne: false
            referencedRelation: "children"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_children_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users_with_profiles"
            referencedColumns: ["auth_id"]
          },
        ]
      }
      conversation_list: {
        Row: {
          content: string | null
          conversation_key: string | null
          created_at: string | null
          id: string | null
          read: boolean | null
          receiver_avatar: string | null
          receiver_email: string | null
          receiver_id: string | null
          receiver_name: string | null
          sender_avatar: string | null
          sender_email: string | null
          sender_id: string | null
          sender_name: string | null
        }
        ComputedFields: never
        Relationships: [
        ]
      }
      friendships_with_profiles: {
        Row: {
          friend_avatar_url: string | null
          friend_display_name: string | null
          friend_id: string | null
          friendship_created_at: string | null
          friendship_id: string | null
          status: string | null
          user_avatar_url: string | null
          user_display_name: string | null
          user_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "friendships_friend_id_fkey"
            columns: ["friend_id"]
            isOneToOne: false
            referencedRelation: "users_with_profiles"
            referencedColumns: ["auth_id"]
          },
          {
            foreignKeyName: "friendships_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users_with_profiles"
            referencedColumns: ["auth_id"]
          },
        ]
      }
      profile_directory: {
        Row: {
          avatar_url: string | null
          color: string | null
          display_name: string | null
          first_name: string | null
          last_name: string | null
          user_id: string | null
          username: string | null
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          color?: string | null
          display_name?: string | null
          first_name?: string | null
          last_name?: string | null
          user_id?: string | null
          username?: string | null
        }
        Update: {
          avatar_url?: string | null
          color?: string | null
          display_name?: string | null
          first_name?: string | null
          last_name?: string | null
          user_id?: string | null
          username?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "user_profiles_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "users_with_profiles"
            referencedColumns: ["auth_id"]
          },
        ]
      }
      users_with_profiles: {
        Row: {
          age: number | null
          auth_created_at: string | null
          auth_email: string | null
          auth_id: string | null
          avatar_url: string | null
          birth_date: string | null
          display_name: string | null
          first_name: string | null
          is_online: boolean | null
          is_searchable: boolean | null
          last_name: string | null
          last_seen: string | null
          phone_number: string | null
          profile_created_at: string | null
          profile_id: string | null
          profile_updated_at: string | null
        }
        ComputedFields: never
        Relationships: []
      }
    }
    Functions: {
      add_due_shared_costs: { Args: { p_today: string }; Returns: number }
      shared_cost_people: {
        Args: Record<PropertyKey, never>
        Returns: { user_id: string; name: string | null }[]
      }
      add_due_recurring_expenses: {
        Args: { p_child: string; p_today: string }
        Returns: number
      }
      accept_friend_request: {
        Args: { friendship_uuid: string }
        Returns: Json
      }
      complete_onboarding: {
        Args: { p_birth_date: string; p_country: string }
        Returns: Json
      }
      activity_needs_approval: {
        Args: { p_author: string; p_child_id: string }
        Returns: boolean
      }
      add_conversation_participant: {
        Args: { p_conversation_id: string; p_user_id: string }
        Returns: undefined
      }
      add_conversation_participants: {
        Args: { p_conversation_id: string; p_user_ids: string[] }
        Returns: undefined
      }
      approve_custody_schedule_change_request: {
        Args: { p_request: string }
        Returns: Json
      }
      block_user: { Args: { p_user_id: string }; Returns: undefined }
      can_start_chat_with: { Args: { p_user_id: string }; Returns: boolean }
      can_view_profile: { Args: { target_user: string }; Returns: boolean }
      change_username: { Args: { p_username: string }; Returns: Json }
      answer_payment: {
        Args: { p_answer: string; p_id: string }
        Returns: string
      }
      child_guardian_count: { Args: { target_child: string }; Returns: number }
      close_poll: {
        Args: { p_id: string }
        Returns: undefined
      }
      conversation_overview: {
        Args: Record<PropertyKey, never>
        Returns: {
          conversation_id: string
          last_message: string
          last_message_id: string
          last_message_read: boolean
          last_message_sender_id: string
          last_message_time: string
          unread_count: number
        }[]
      }
      create_conversation: {
        Args: {
          p_created_by: string
          p_participant_ids: string[]
          p_title?: string
        }
        Returns: string
      }
      create_poll: {
        Args: { p_conversation: string; p_message: string; p_multiple: boolean; p_options: string[]; p_question: string }
        Returns: string
      }
      create_shared_list: {
        Args: {
          p_due: string
          p_id: string
          p_items: string[]
          p_notes: string | null
          p_people: string[]
          p_start: string
          p_title: string
        }
        Returns: string
      }
      decline_friend_request: {
        Args: { friendship_uuid: string }
        Returns: Json
      }
      former_people: {
        Args: Record<PropertyKey, never>
        Returns: { user_id: string; name: string | null; deleted: boolean }[]
      }
      delete_child: { Args: { child_uuid: string }; Returns: undefined }
      delete_my_account: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      doplan_is_valid_birth_date: { Args: { value: string }; Returns: boolean }
      family_pro_status: { Args: Record<PropertyKey, never>; Returns: Json }
      find_profile_by_username: {
        Args: { candidate_username: string }
        Returns: {
          avatar_url: string
          display_name: string
          user_id: string
          username: string
        }[]
      }
      find_profile_for_invite: {
        Args: { candidate_email: string }
        Returns: {
          avatar_url: string
          display_name: string
          user_id: string
        }[]
      }
      generate_unique_username: {
        Args: {
          p_display_name: string
          p_email: string
          p_first_name: string
          p_last_name: string
          p_preferred?: string
          p_user_id: string
        }
        Returns: string
      }
      get_or_create_conversation: {
        Args: { user1_uuid: string; user2_uuid: string }
        Returns: string
      }
      get_or_create_direct_channel: {
        Args: { user1_id: string; user2_id: string }
        Returns: string
      }
      get_or_create_direct_conversation: {
        Args: { user1_id: string; user2_id: string }
        Returns: string
      }
      get_shared_lists: {
        Args: never
        Returns: {
          created_at: string
          done: boolean
          done_by: string | null
          due_date: string
          id: string
          in_chat: boolean
          is_member: boolean
          is_owner: boolean
          items: Json
          member_ids: string[]
          notes: string | null
          people: Json
          start_date: string
          title: string
        }[]
      }
      has_block_with_any: { Args: { p_user_ids: string[] }; Returns: boolean }
      invite_child_guardian: {
        Args: { p_child: string; p_email: string }
        Returns: Json
      }
      create_invite_code: {
        Args: { p_children: string[]; p_role?: string }
        Returns: Json
      }
      leave_shared_list: {
        Args: { p_list: string }
        Returns: undefined
      }
      change_shared_list: {
        Args: {
          p_due: string
          p_list: string
          p_notes: string | null
          p_people: string[]
          p_start: string
          p_title: string
        }
        Returns: undefined
      }
      revoke_invite_code: { Args: { p_code: string }; Returns: undefined }
      send_list_in_chat: {
        Args: { p_conversation: string; p_list: string; p_message: string }
        Returns: undefined
      }
      set_shared_list_done: {
        Args: { p_done: boolean; p_list: string }
        Returns: undefined
      }
      use_invite_code: { Args: { p_code: string }; Returns: Json }
      invite_stopped_by: { Args: { p_code?: string; p_invite?: string }; Returns: string | null }
      guardian_places: {
        Args: { p_children: string[] }
        Returns: { child_id: string; places: number }[]
      }
      invite_child_guardian_by_user: {
        Args: { p_child: string; p_user: string }
        Returns: Json
      }
      invite_family_child: {
        Args: { p_child: string; p_email?: string; p_user?: string }
        Returns: Json
      }
      am_kid_of: { Args: { p_child: string }; Returns: boolean }
      is_child_guardian: { Args: { target_child: string }; Returns: boolean }
      is_placeholder_display_name: {
        Args: { input_text: string }
        Returns: boolean
      }
      leave_conversation: {
        Args: { p_conversation_id: string }
        Returns: undefined
      }
      list_blocked_users: {
        Args: Record<PropertyKey, never>
        Returns: {
          avatar_url: string
          blocked_at: string
          display_name: string
          user_id: string
          username: string
        }[]
      }
      list_my_child_invites: {
        Args: Record<PropertyKey, never>
        Returns: {
          child_id: string
          child_name: string
          created_at: string
          invite_id: string
          inviter_name: string
        }[]
      }
      mark_all_messages_read: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      message_blocked: {
        Args: { p_conversation_id: string; p_receiver_id: string }
        Returns: boolean
      }
      normalize_username: { Args: { input_text: string }; Returns: string }
      remind_pending_custody_requests: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      remove_conversation_participant: {
        Args: { p_conversation_id: string; p_user_id: string }
        Returns: undefined
      }
      set_calendar_link: {
        Args: { p_action: string; p_language?: string; p_timezone?: string }
        Returns: string | null
      }
      request_care: {
        Args: {
          p_child_names: string
          p_children: string[]
          p_conversation: string
          p_days: Json
          p_message: string
          p_note?: string
        }
        Returns: string
      }
      answer_care_request: {
        Args: { p_answer: string; p_id: string }
        Returns: string
      }
      get_care_requests: {
        Args: { p_conversation: string }
        Returns: {
          accepted_by: string | null
          approval: string | null
          child_ids: string[]
          child_names: string
          created_at: string
          days: Json
          declined_by: string[]
          id: string
          note: string | null
          requested_by: string
          status: string
        }[]
      }
      request_payment: {
        Args: {
          p_amount: number
          p_child_parts?: Json
          p_children?: string[]
          p_conversation?: string
          p_currency: string
          p_date?: string
          p_expense_amount?: number
          p_from: string
          p_message: string
          p_note?: string
          p_payer_name?: string
          p_people?: Json
          p_share_weights?: Json
          p_shared_with?: string[]
          p_swish_number?: string
        }
        Returns: string
      }
      remind_about_request: {
        Args: { p_id: string; p_kind: string }
        Returns: Json
      }
      respond_child_guardian_invite: {
        Args: { p_accept: boolean; p_invite: string }
        Returns: Json
      }
      revoke_child_guardian_invite: {
        Args: { p_invite: string }
        Returns: Json
      }
      send_friend_request: { Args: { friend_email: string }; Returns: Json }
      see_handover: { Args: { p_ids: string[] }; Returns: undefined }
      invite_guests: {
        Args: { p_answer_by?: string; p_event: string; p_timezone: string }
        Returns: string
      }
      send_handover: {
        Args: { p_day: string; p_notes: Json; p_to: string[] }
        Returns: undefined
      }
      send_translated_push: {
        Args: {
          body_en: string
          body_sv: string
          push_data?: Json
          target_user_ids: string[]
          title_en: string
          title_sv: string
        }
        Returns: undefined
      }
      set_conversation_admin: {
        Args: {
          p_conversation_id: string
          p_is_admin: boolean
          p_user_id: string
        }
        Returns: undefined
      }
      set_message_pinned: {
        Args: { p_message_id: string; p_pinned: boolean }
        Returns: undefined
      }
      set_without_schedule: {
        Args: { p_children: string[]; p_without: boolean }
        Returns: undefined
      }
      set_message_reaction: {
        Args: { p_emoji: string | null; p_message_id: string }
        Returns: undefined
      }
      shares_child_with: { Args: { p_user: string }; Returns: boolean }
      submit_report: {
        Args: {
          p_details?: string
          p_message_id: string
          p_reason: string
          p_user_id: string
        }
        Returns: string
      }
      subscription_is_live: {
        Args: { p_expires_at: string; p_status: string }
        Returns: boolean
      }
      swedish_day: { Args: { day: string }; Returns: string }
      sync_family_subscription: {
        Args: {
          p_active: boolean
          p_expires_at?: string
          p_in_trial?: boolean
          p_product_id?: string
          p_store?: string
        }
        Returns: undefined
      }
      vote_poll: {
        Args: { p_choices: number[]; p_id: string }
        Returns: string
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
