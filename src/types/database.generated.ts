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
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      app_roles: {
        Row: {
          created_at: string
          description: string
          role: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string
          role: string
        }
        Update: {
          created_at?: string
          description?: string
          role?: string
        }
        Relationships: []
      }
      exercise_videos: {
        Row: {
          created_at: string
          embed_url: string
          exercise_key: string
          license_label: string | null
          notes: string | null
          raw_url: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          embed_url: string
          exercise_key: string
          license_label?: string | null
          notes?: string | null
          raw_url: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          created_at?: string
          embed_url?: string
          exercise_key?: string
          license_label?: string | null
          notes?: string | null
          raw_url?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      exercises: {
        Row: {
          created_at: string
          day: string | null
          id: string
          name: string
          note: string
          routine: string | null
          sets: string
          student_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          day?: string | null
          id: string
          name: string
          note: string
          routine?: string | null
          sets: string
          student_id: string
          user_id?: string
        }
        Update: {
          created_at?: string
          day?: string | null
          id?: string
          name?: string
          note?: string
          routine?: string | null
          sets?: string
          student_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "exercises_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      global_exercises: {
        Row: {
          category: string
          created_at: string
          equipment: string
          gif_url: string
          id: string
          image_url: string
          instructions_en: string[] | null
          instructions_es: string[] | null
          muscle_group: string
          name: string
          original_name: string | null
          target: string
        }
        ComputedFields: never
        Insert: {
          category: string
          created_at?: string
          equipment: string
          gif_url: string
          id: string
          image_url: string
          instructions_en?: string[] | null
          instructions_es?: string[] | null
          muscle_group: string
          name: string
          original_name?: string | null
          target: string
        }
        Update: {
          category?: string
          created_at?: string
          equipment?: string
          gif_url?: string
          id?: string
          image_url?: string
          instructions_en?: string[] | null
          instructions_es?: string[] | null
          muscle_group?: string
          name?: string
          original_name?: string | null
          target?: string
        }
        Relationships: []
      }
      session_completions: {
        Row: {
          completed: boolean
          created_at: string
          session_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          completed?: boolean
          created_at?: string
          session_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          completed?: boolean
          created_at?: string
          session_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "session_completions_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      sessions: {
        Row: {
          created_at: string
          day: string
          duration: number
          focus: string
          id: string
          student_id: string
          time: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          day: string
          duration: number
          focus: string
          id: string
          student_id: string
          time: string
          user_id?: string
        }
        Update: {
          created_at?: string
          day?: string
          duration?: number
          focus?: string
          id?: string
          student_id?: string
          time?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sessions_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      student_claim_attempts: {
        Row: {
          attempted_at: string
          id: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attempted_at?: string
          id?: number
          user_id: string
        }
        Update: {
          attempted_at?: string
          id?: number
          user_id?: string
        }
        Relationships: []
      }
      student_payments: {
        Row: {
          created_at: string
          due_day: number
          id: string
          last_paid_at: string | null
          month_ref: string
          monthly_fee: number
          note: string | null
          payment_method: string
          pix_key_snapshot: string | null
          status: string
          student_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          due_day?: number
          id?: string
          last_paid_at?: string | null
          month_ref: string
          monthly_fee?: number
          note?: string | null
          payment_method?: string
          pix_key_snapshot?: string | null
          status?: string
          student_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          due_day?: number
          id?: string
          last_paid_at?: string | null
          month_ref?: string
          monthly_fee?: number
          note?: string | null
          payment_method?: string
          pix_key_snapshot?: string | null
          status?: string
          student_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "student_payments_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      student_progress_entries: {
        Row: {
          created_at: string
          delta: number
          id: string
          is_completing: boolean | null
          score: number
          session_id: string | null
          source: string
          student_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          delta: number
          id?: string
          is_completing?: boolean | null
          score: number
          session_id?: string | null
          source?: string
          student_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          delta?: number
          id?: string
          is_completing?: boolean | null
          score?: number
          session_id?: string | null
          source?: string
          student_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "student_progress_entries_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_progress_entries_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      student_set_logs: {
        Row: {
          completed_at: string
          created_at: string
          exercise_key: string
          exercise_name: string
          id: string
          load: number | null
          reps: number | null
          routine_day: string
          step_id: string
          step_label: string
          student_id: string
          student_user_id: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string
          created_at?: string
          exercise_key: string
          exercise_name: string
          id: string
          load?: number | null
          reps?: number | null
          routine_day?: string
          step_id: string
          step_label?: string
          student_id: string
          student_user_id: string
        }
        Update: {
          completed_at?: string
          created_at?: string
          exercise_key?: string
          exercise_name?: string
          id?: string
          load?: number | null
          reps?: number | null
          routine_day?: string
          step_id?: string
          step_label?: string
          student_id?: string
          student_user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "student_set_logs_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      students: {
        Row: {
          access_end_date: string | null
          access_start_date: string | null
          adherence: number
          created_at: string
          id: string
          name: string
          next_session: string
          objective: string
          plan: string
          sex: string | null
          share_code: string
          streak: number
          student_user_id: string | null
          training_level: string | null
          user_id: string
          whatsapp: string | null
          workout_type: string | null
        }
        ComputedFields: never
        Insert: {
          access_end_date?: string | null
          access_start_date?: string | null
          adherence?: number
          created_at?: string
          id: string
          name: string
          next_session: string
          objective: string
          plan: string
          sex?: string | null
          share_code?: string
          streak?: number
          student_user_id?: string | null
          training_level?: string | null
          user_id?: string
          whatsapp?: string | null
          workout_type?: string | null
        }
        Update: {
          access_end_date?: string | null
          access_start_date?: string | null
          adherence?: number
          created_at?: string
          id?: string
          name?: string
          next_session?: string
          objective?: string
          plan?: string
          sex?: string | null
          share_code?: string
          streak?: number
          student_user_id?: string | null
          training_level?: string | null
          user_id?: string
          whatsapp?: string | null
          workout_type?: string | null
        }
        Relationships: []
      }
      trainer_profiles: {
        Row: {
          bio: string | null
          coach_avatar_url: string | null
          coach_title: string
          created_at: string
          current_period_end: string | null
          display_name: string
          instagram: string | null
          phone: string | null
          pix_key: string | null
          plan: string
          stripe_customer_id: string | null
          stripe_subscription_id: string | null
          subscription_status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          bio?: string | null
          coach_avatar_url?: string | null
          coach_title?: string
          created_at?: string
          current_period_end?: string | null
          display_name?: string
          instagram?: string | null
          phone?: string | null
          pix_key?: string | null
          plan?: string
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          subscription_status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          bio?: string | null
          coach_avatar_url?: string | null
          coach_title?: string
          created_at?: string
          current_period_end?: string | null
          display_name?: string
          instagram?: string | null
          phone?: string | null
          pix_key?: string | null
          plan?: string
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          subscription_status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          assigned_by: string | null
          created_at: string
          role: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          assigned_by?: string | null
          created_at?: string
          role: string
          user_id: string
        }
        Update: {
          assigned_by?: string | null
          created_at?: string
          role?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_roles_role_fkey"
            columns: ["role"]
            isOneToOne: false
            referencedRelation: "app_roles"
            referencedColumns: ["role"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      claim_student_access: {
        Args: { input_code: string }
        Returns: {
          student_id: string
          student_name: string
        }[]
      }
      get_student_portal_finance: {
        Args: Record<PropertyKey, never>
        Returns: {
          due_day: number
          last_paid_at: string
          month_ref: string
          monthly_fee: number
          payment_status: string
          pix_key: string
          student_id: string
        }[]
      }
      has_role: { Args: { check_role: string }; Returns: boolean }
      is_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_trainer: { Args: Record<PropertyKey, never>; Returns: boolean }
      save_student_workout_atomic: {
        Args: { input_exercises: Json; input_student_id: string }
        Returns: {
          saved_count: number
        }[]
      }
      sync_student_progress_atomic: {
        Args: {
          input_adherence_delta: number
          input_is_completing: boolean
          input_session_id: string
          input_streak_delta: number
          input_student_id: string
        }
        Returns: {
          next_adherence: number
          next_streak: number
        }[]
      }
      upsert_student_payment: {
        Args: {
          input_due_day: number
          input_mark_paid: boolean
          input_month_ref: string
          input_monthly_fee: number
          input_note?: string
          input_pix_key: string
          input_student_id: string
        }
        Returns: {
          last_paid_at: string
          payment_id: string
          status: string
        }[]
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
