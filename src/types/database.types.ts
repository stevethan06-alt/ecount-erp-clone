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
    PostgrestVersion: "17.2"
  }
  public: {
    Tables: {
      announcements: {
        Row: {
          author_id: string | null
          body: string
          branch_id: string | null
          id: string
          is_pinned: boolean
          published_at: string
          title: string
        }
        ComputedFields: never
        Insert: {
          author_id?: string | null
          body: string
          branch_id?: string | null
          id?: string
          is_pinned?: boolean
          published_at?: string
          title: string
        }
        Update: {
          author_id?: string | null
          body?: string
          branch_id?: string | null
          id?: string
          is_pinned?: boolean
          published_at?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "announcements_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
        ]
      }
      approval_requests: {
        Row: {
          branch_id: string
          content: string | null
          created_at: string
          current_step: number
          current_approver_id: string | null
          due_date: string | null
          estimated_amount: number | null
          id: string
          ref_doc_id: string | null
          ref_doc_type: string | null
          request_no: string
          request_type: string
          requester_id: string | null
          status: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          content?: string | null
          created_at?: string
          current_step?: number
          current_approver_id?: string | null
          due_date?: string | null
          estimated_amount?: number | null
          id?: string
          ref_doc_id?: string | null
          ref_doc_type?: string | null
          request_no: string
          request_type?: string
          requester_id?: string | null
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          branch_id?: string
          content?: string | null
          created_at?: string
          current_step?: number
          current_approver_id?: string | null
          due_date?: string | null
          estimated_amount?: number | null
          id?: string
          ref_doc_id?: string | null
          ref_doc_type?: string | null
          request_no?: string
          request_type?: string
          requester_id?: string | null
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "approval_requests_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
        ]
      }
      approval_steps: {
        Row: {
          acted_by: string | null
          approver_id: string | null
          approver_role: string | null
          comment: string | null
          decided_at: string | null
          decision: string
          id: string
          request_id: string
          step_order: number
        }
        ComputedFields: never
        Insert: {
          acted_by?: string | null
          approver_id?: string | null
          approver_role?: string | null
          comment?: string | null
          decided_at?: string | null
          decision?: string
          id?: string
          request_id: string
          step_order: number
        }
        Update: {
          acted_by?: string | null
          approver_id?: string | null
          approver_role?: string | null
          comment?: string | null
          decided_at?: string | null
          decision?: string
          id?: string
          request_id?: string
          step_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "approval_steps_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "approval_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      attendances: {
        Row: {
          check_in: string | null
          check_out: string | null
          employee_id: string
          id: string
          note: string | null
          overtime_hours: number
          status: string
          work_date: string
        }
        ComputedFields: never
        Insert: {
          check_in?: string | null
          check_out?: string | null
          employee_id: string
          id?: string
          note?: string | null
          overtime_hours?: number
          status?: string
          work_date: string
        }
        Update: {
          check_in?: string | null
          check_out?: string | null
          employee_id?: string
          id?: string
          note?: string | null
          overtime_hours?: number
          status?: string
          work_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "attendances_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_logs: {
        Row: {
          action: string
          actor_id: string | null
          branch_id: string | null
          created_at: string
          entity_code: string | null
          entity_id: string | null
          entity_type: string
          id: number
          ip_address: unknown
          new_data: Json | null
          old_data: Json | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          branch_id?: string | null
          created_at?: string
          entity_code?: string | null
          entity_id?: string | null
          entity_type: string
          id?: number
          ip_address?: unknown
          new_data?: Json | null
          old_data?: Json | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          branch_id?: string | null
          created_at?: string
          entity_code?: string | null
          entity_id?: string | null
          entity_type?: string
          id?: number
          ip_address?: unknown
          new_data?: Json | null
          old_data?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_logs_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
        ]
      }
      bank_accounts: {
        Row: {
          account_number: string | null
          account_type: string
          bank_name: string | null
          branch_id: string
          code: string
          created_at: string
          currency: string
          gl_account_code: string
          id: string
          is_active: boolean
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_number?: string | null
          account_type: string
          bank_name?: string | null
          branch_id: string
          code: string
          created_at?: string
          currency?: string
          gl_account_code: string
          id?: string
          is_active?: boolean
          name: string
          updated_at?: string
        }
        Update: {
          account_number?: string | null
          account_type?: string
          bank_name?: string | null
          branch_id?: string
          code?: string
          created_at?: string
          currency?: string
          gl_account_code?: string
          id?: string
          is_active?: boolean
          name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "bank_accounts_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bank_accounts_gl_account_code_fkey"
            columns: ["gl_account_code"]
            isOneToOne: false
            referencedRelation: "chart_of_accounts"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "bank_accounts_gl_account_code_fkey"
            columns: ["gl_account_code"]
            isOneToOne: false
            referencedRelation: "v_account_balances"
            referencedColumns: ["account_code"]
          },
        ]
      }
      bom_lines: {
        Row: {
          bom_id: string
          id: string
          line_no: number
          material_item_id: string
          note: string | null
          qty_required: number
          scrap_rate: number
        }
        ComputedFields: never
        Insert: {
          bom_id: string
          id?: string
          line_no: number
          material_item_id: string
          note?: string | null
          qty_required: number
          scrap_rate?: number
        }
        Update: {
          bom_id?: string
          id?: string
          line_no?: number
          material_item_id?: string
          note?: string | null
          qty_required?: number
          scrap_rate?: number
        }
        Relationships: [
          {
            foreignKeyName: "bom_lines_bom_id_fkey"
            columns: ["bom_id"]
            isOneToOne: false
            referencedRelation: "boms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bom_lines_material_item_id_fkey"
            columns: ["material_item_id"]
            isOneToOne: false
            referencedRelation: "items"
            referencedColumns: ["id"]
          },
        ]
      }
      boms: {
        Row: {
          code: string
          created_at: string
          finished_item_id: string
          id: string
          is_active: boolean
          is_default: boolean
          name: string
          output_qty: number
          updated_at: string
          version: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          finished_item_id: string
          id?: string
          is_active?: boolean
          is_default?: boolean
          name: string
          output_qty?: number
          updated_at?: string
          version?: string
        }
        Update: {
          code?: string
          created_at?: string
          finished_item_id?: string
          id?: string
          is_active?: boolean
          is_default?: boolean
          name?: string
          output_qty?: number
          updated_at?: string
          version?: string
        }
        Relationships: [
          {
            foreignKeyName: "boms_finished_item_id_fkey"
            columns: ["finished_item_id"]
            isOneToOne: false
            referencedRelation: "items"
            referencedColumns: ["id"]
          },
        ]
      }
      branches: {
        Row: {
          address: string | null
          code: string
          created_at: string
          id: string
          is_active: boolean
          name: string
          phone: string | null
          tax_code: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          code: string
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          phone?: string | null
          tax_code?: string | null
          updated_at?: string
        }
        Update: {
          address?: string | null
          code?: string
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          phone?: string | null
          tax_code?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      calendar_events: {
        Row: {
          branch_id: string | null
          created_at: string
          description: string | null
          end_at: string
          id: string
          is_company_wide: boolean
          owner_id: string | null
          start_at: string
          title: string
        }
        ComputedFields: never
        Insert: {
          branch_id?: string | null
          created_at?: string
          description?: string | null
          end_at: string
          id?: string
          is_company_wide?: boolean
          owner_id?: string | null
          start_at: string
          title: string
        }
        Update: {
          branch_id?: string | null
          created_at?: string
          description?: string | null
          end_at?: string
          id?: string
          is_company_wide?: boolean
          owner_id?: string | null
          start_at?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "calendar_events_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
        ]
      }
      chart_of_accounts: {
        Row: {
          account_group: string
          code: string
          created_at: string
          id: string
          is_active: boolean
          is_detail: boolean
          name: string
          normal_side: string
          parent_code: string | null
          track_partner: boolean
        }
        ComputedFields: never
        Insert: {
          account_group: string
          code: string
          created_at?: string
          id?: string
          is_active?: boolean
          is_detail?: boolean
          name: string
          normal_side: string
          parent_code?: string | null
          track_partner?: boolean
        }
        Update: {
          account_group?: string
          code?: string
          created_at?: string
          id?: string
          is_active?: boolean
          is_detail?: boolean
          name?: string
          normal_side?: string
          parent_code?: string | null
          track_partner?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "chart_of_accounts_parent_code_fkey"
            columns: ["parent_code"]
            isOneToOne: false
            referencedRelation: "chart_of_accounts"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "chart_of_accounts_parent_code_fkey"
            columns: ["parent_code"]
            isOneToOne: false
            referencedRelation: "v_account_balances"
            referencedColumns: ["account_code"]
          },
        ]
      }
      commercial_document_lines: {
        Row: {
          description: string | null
          discount_rate: number
          document_id: string
          id: string
          item_id: string
          line_no: number
          line_subtotal: number
          line_tax: number
          line_total: number
          qty: number
          unit_price: number
          vat_rate: number
        }
        ComputedFields: never
        Insert: {
          description?: string | null
          discount_rate?: number
          document_id: string
          id?: string
          item_id: string
          line_no: number
          line_subtotal?: number
          line_tax?: number
          line_total?: number
          qty: number
          unit_price?: number
          vat_rate?: number
        }
        Update: {
          description?: string | null
          discount_rate?: number
          document_id?: string
          id?: string
          item_id?: string
          line_no?: number
          line_subtotal?: number
          line_tax?: number
          line_total?: number
          qty?: number
          unit_price?: number
          vat_rate?: number
        }
        Relationships: [
          {
            foreignKeyName: "commercial_document_lines_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "commercial_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commercial_document_lines_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "items"
            referencedColumns: ["id"]
          },
        ]
      }
      commercial_documents: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          branch_id: string
          cancelled_at: string | null
          cancelled_by: string | null
          created_at: string
          created_by: string | null
          currency: string
          discount_amount: number
          doc_date: string
          doc_no: string
          doc_type: string
          due_date: string | null
          exchange_rate: number
          flow: string
          id: string
          note: string | null
          partner_id: string
          status: Database["public"]["Enums"]["doc_status"]
          subtotal_amount: number
          tax_amount: number
          total_amount: number
          updated_at: string
          warehouse_id: string | null
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          branch_id: string
          cancelled_at?: string | null
          cancelled_by?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          discount_amount?: number
          doc_date?: string
          doc_no: string
          doc_type: string
          due_date?: string | null
          exchange_rate?: number
          flow: string
          id?: string
          note?: string | null
          partner_id: string
          status?: Database["public"]["Enums"]["doc_status"]
          subtotal_amount?: number
          tax_amount?: number
          total_amount?: number
          updated_at?: string
          warehouse_id?: string | null
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          branch_id?: string
          cancelled_at?: string | null
          cancelled_by?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          discount_amount?: number
          doc_date?: string
          doc_no?: string
          doc_type?: string
          due_date?: string | null
          exchange_rate?: number
          flow?: string
          id?: string
          note?: string | null
          partner_id?: string
          status?: Database["public"]["Enums"]["doc_status"]
          subtotal_amount?: number
          tax_amount?: number
          total_amount?: number
          updated_at?: string
          warehouse_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "commercial_documents_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commercial_documents_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "partners"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commercial_documents_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "v_partner_balances"
            referencedColumns: ["partner_id"]
          },
          {
            foreignKeyName: "commercial_documents_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      document_links: {
        Row: {
          branch_id: string | null
          created_at: string
          created_by: string | null
          id: string
          link_type: string
          note: string | null
          source_doc_id: string
          source_doc_no: string | null
          source_doc_type: string
          target_doc_id: string
          target_doc_no: string | null
          target_doc_type: string
        }
        ComputedFields: never
        Insert: {
          branch_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          link_type?: string
          note?: string | null
          source_doc_id: string
          source_doc_no?: string | null
          source_doc_type: string
          target_doc_id: string
          target_doc_no?: string | null
          target_doc_type: string
        }
        Update: {
          branch_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          link_type?: string
          note?: string | null
          source_doc_id?: string
          source_doc_no?: string | null
          source_doc_type?: string
          target_doc_id?: string
          target_doc_no?: string | null
          target_doc_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "document_links_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
        ]
      }
      document_sequences: {
        Row: {
          branch_id: string
          doc_type: string
          id: string
          last_number: number
          period_ym: string
          prefix: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          doc_type: string
          id?: string
          last_number?: number
          period_ym: string
          prefix: string
          updated_at?: string
        }
        Update: {
          branch_id?: string
          doc_type?: string
          id?: string
          last_number?: number
          period_ym?: string
          prefix?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "document_sequences_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
        ]
      }
      employees: {
        Row: {
          allowance: number
          base_salary: number
          branch_id: string
          code: string
          created_at: string
          department: string
          email: string | null
          full_name: string
          hire_date: string
          id: string
          is_active: boolean
          phone: string | null
          position: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          allowance?: number
          base_salary?: number
          branch_id: string
          code: string
          created_at?: string
          department: string
          email?: string | null
          full_name: string
          hire_date: string
          id?: string
          is_active?: boolean
          phone?: string | null
          position: string
          updated_at?: string
        }
        Update: {
          allowance?: number
          base_salary?: number
          branch_id?: string
          code?: string
          created_at?: string
          department?: string
          email?: string | null
          full_name?: string
          hire_date?: string
          id?: string
          is_active?: boolean
          phone?: string | null
          position?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "employees_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
        ]
      }
      fixed_assets: {
        Row: {
          accum_depr_account: string
          acquired_date: string
          asset_account_code: string
          branch_id: string
          code: string
          created_at: string
          expense_account: string
          id: string
          name: string
          original_cost: number
          status: string
          useful_life_months: number
        }
        ComputedFields: never
        Insert: {
          accum_depr_account: string
          acquired_date: string
          asset_account_code: string
          branch_id: string
          code: string
          created_at?: string
          expense_account: string
          id?: string
          name: string
          original_cost: number
          status?: string
          useful_life_months: number
        }
        Update: {
          accum_depr_account?: string
          acquired_date?: string
          asset_account_code?: string
          branch_id?: string
          code?: string
          created_at?: string
          expense_account?: string
          id?: string
          name?: string
          original_cost?: number
          status?: string
          useful_life_months?: number
        }
        Relationships: [
          {
            foreignKeyName: "fixed_assets_accum_depr_account_fkey"
            columns: ["accum_depr_account"]
            isOneToOne: false
            referencedRelation: "chart_of_accounts"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "fixed_assets_accum_depr_account_fkey"
            columns: ["accum_depr_account"]
            isOneToOne: false
            referencedRelation: "v_account_balances"
            referencedColumns: ["account_code"]
          },
          {
            foreignKeyName: "fixed_assets_asset_account_code_fkey"
            columns: ["asset_account_code"]
            isOneToOne: false
            referencedRelation: "chart_of_accounts"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "fixed_assets_asset_account_code_fkey"
            columns: ["asset_account_code"]
            isOneToOne: false
            referencedRelation: "v_account_balances"
            referencedColumns: ["account_code"]
          },
          {
            foreignKeyName: "fixed_assets_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fixed_assets_expense_account_fkey"
            columns: ["expense_account"]
            isOneToOne: false
            referencedRelation: "chart_of_accounts"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "fixed_assets_expense_account_fkey"
            columns: ["expense_account"]
            isOneToOne: false
            referencedRelation: "v_account_balances"
            referencedColumns: ["account_code"]
          },
        ]
      }
      inventory_document_lines: {
        Row: {
          document_id: string
          id: string
          item_id: string
          line_no: number
          lot_no: string | null
          note: string | null
          qty: number
          unit_cost: number
        }
        ComputedFields: never
        Insert: {
          document_id: string
          id?: string
          item_id: string
          line_no: number
          lot_no?: string | null
          note?: string | null
          qty: number
          unit_cost?: number
        }
        Update: {
          document_id?: string
          id?: string
          item_id?: string
          line_no?: number
          lot_no?: string | null
          note?: string | null
          qty?: number
          unit_cost?: number
        }
        Relationships: [
          {
            foreignKeyName: "inventory_document_lines_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "inventory_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_document_lines_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "items"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_documents: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          branch_id: string
          cancelled_at: string | null
          cancelled_by: string | null
          created_at: string
          created_by: string | null
          doc_date: string
          doc_no: string
          doc_type: string
          id: string
          partner_id: string | null
          reference_note: string | null
          reversal_of_id: string | null
          status: Database["public"]["Enums"]["doc_status"]
          to_warehouse_id: string | null
          updated_at: string
          warehouse_id: string
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          branch_id: string
          cancelled_at?: string | null
          cancelled_by?: string | null
          created_at?: string
          created_by?: string | null
          doc_date?: string
          doc_no: string
          doc_type: string
          id?: string
          partner_id?: string | null
          reference_note?: string | null
          reversal_of_id?: string | null
          status?: Database["public"]["Enums"]["doc_status"]
          to_warehouse_id?: string | null
          updated_at?: string
          warehouse_id: string
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          branch_id?: string
          cancelled_at?: string | null
          cancelled_by?: string | null
          created_at?: string
          created_by?: string | null
          doc_date?: string
          doc_no?: string
          doc_type?: string
          id?: string
          partner_id?: string | null
          reference_note?: string | null
          reversal_of_id?: string | null
          status?: Database["public"]["Enums"]["doc_status"]
          to_warehouse_id?: string | null
          updated_at?: string
          warehouse_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_documents_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_documents_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "partners"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_documents_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "v_partner_balances"
            referencedColumns: ["partner_id"]
          },
          {
            foreignKeyName: "inventory_documents_reversal_of_id_fkey"
            columns: ["reversal_of_id"]
            isOneToOne: false
            referencedRelation: "inventory_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_documents_to_warehouse_id_fkey"
            columns: ["to_warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_documents_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      item_categories: {
        Row: {
          code: string
          created_at: string
          id: string
          is_active: boolean
          name: string
          parent_id: string | null
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          parent_id?: string | null
        }
        Update: {
          code?: string
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          parent_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "item_categories_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "item_categories"
            referencedColumns: ["id"]
          },
        ]
      }
      items: {
        Row: {
          barcode: string | null
          category_id: string | null
          code: string
          cogs_account_code: string | null
          created_at: string
          id: string
          inventory_account_code: string | null
          is_active: boolean
          item_type: string
          name: string
          revenue_account_code: string | null
          safety_stock: number
          spec: string | null
          standard_purchase_price: number
          standard_sale_price: number
          unit: string
          updated_at: string
          vat_rate: number
        }
        ComputedFields: never
        Insert: {
          barcode?: string | null
          category_id?: string | null
          code: string
          cogs_account_code?: string | null
          created_at?: string
          id?: string
          inventory_account_code?: string | null
          is_active?: boolean
          item_type: string
          name: string
          revenue_account_code?: string | null
          safety_stock?: number
          spec?: string | null
          standard_purchase_price?: number
          standard_sale_price?: number
          unit: string
          updated_at?: string
          vat_rate?: number
        }
        Update: {
          barcode?: string | null
          category_id?: string | null
          code?: string
          cogs_account_code?: string | null
          created_at?: string
          id?: string
          inventory_account_code?: string | null
          is_active?: boolean
          item_type?: string
          name?: string
          revenue_account_code?: string | null
          safety_stock?: number
          spec?: string | null
          standard_purchase_price?: number
          standard_sale_price?: number
          unit?: string
          updated_at?: string
          vat_rate?: number
        }
        Relationships: [
          {
            foreignKeyName: "items_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "item_categories"
            referencedColumns: ["id"]
          },
        ]
      }
      journal_entries: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          branch_id: string
          cancelled_at: string | null
          cancelled_by: string | null
          created_at: string
          created_by: string | null
          description: string
          entry_date: string
          entry_no: string
          entry_type: string
          id: string
          reversal_of_id: string | null
          source_doc_id: string | null
          source_doc_type: string | null
          status: Database["public"]["Enums"]["doc_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          branch_id: string
          cancelled_at?: string | null
          cancelled_by?: string | null
          created_at?: string
          created_by?: string | null
          description: string
          entry_date?: string
          entry_no: string
          entry_type: string
          id?: string
          reversal_of_id?: string | null
          source_doc_id?: string | null
          source_doc_type?: string | null
          status?: Database["public"]["Enums"]["doc_status"]
          updated_at?: string
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          branch_id?: string
          cancelled_at?: string | null
          cancelled_by?: string | null
          created_at?: string
          created_by?: string | null
          description?: string
          entry_date?: string
          entry_no?: string
          entry_type?: string
          id?: string
          reversal_of_id?: string | null
          source_doc_id?: string | null
          source_doc_type?: string | null
          status?: Database["public"]["Enums"]["doc_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "journal_entries_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journal_entries_reversal_of_id_fkey"
            columns: ["reversal_of_id"]
            isOneToOne: false
            referencedRelation: "journal_entries"
            referencedColumns: ["id"]
          },
        ]
      }
      journal_lines: {
        Row: {
          account_code: string
          bank_account_id: string | null
          credit: number
          debit: number
          description: string | null
          entry_id: string
          id: string
          line_no: number
          partner_id: string | null
        }
        ComputedFields: never
        Insert: {
          account_code: string
          bank_account_id?: string | null
          credit?: number
          debit?: number
          description?: string | null
          entry_id: string
          id?: string
          line_no: number
          partner_id?: string | null
        }
        Update: {
          account_code?: string
          bank_account_id?: string | null
          credit?: number
          debit?: number
          description?: string | null
          entry_id?: string
          id?: string
          line_no?: number
          partner_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "journal_lines_account_code_fkey"
            columns: ["account_code"]
            isOneToOne: false
            referencedRelation: "chart_of_accounts"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "journal_lines_account_code_fkey"
            columns: ["account_code"]
            isOneToOne: false
            referencedRelation: "v_account_balances"
            referencedColumns: ["account_code"]
          },
          {
            foreignKeyName: "journal_lines_bank_account_id_fkey"
            columns: ["bank_account_id"]
            isOneToOne: false
            referencedRelation: "bank_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journal_lines_entry_id_fkey"
            columns: ["entry_id"]
            isOneToOne: false
            referencedRelation: "journal_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journal_lines_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "partners"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journal_lines_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "v_partner_balances"
            referencedColumns: ["partner_id"]
          },
        ]
      }
      leave_requests: {
        Row: {
          created_at: string
          employee_id: string
          from_date: string
          id: string
          leave_type: string
          reason: string | null
          status: Database["public"]["Enums"]["doc_status"]
          to_date: string
          total_days: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          employee_id: string
          from_date: string
          id?: string
          leave_type: string
          reason?: string | null
          status?: Database["public"]["Enums"]["doc_status"]
          to_date: string
          total_days: number
        }
        Update: {
          created_at?: string
          employee_id?: string
          from_date?: string
          id?: string
          leave_type?: string
          reason?: string | null
          status?: Database["public"]["Enums"]["doc_status"]
          to_date?: string
          total_days?: number
        }
        Relationships: [
          {
            foreignKeyName: "leave_requests_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      partners: {
        Row: {
          address: string | null
          code: string
          contact_person: string | null
          created_at: string
          credit_limit: number
          email: string | null
          id: string
          is_active: boolean
          name: string
          partner_type: string
          payment_term_days: number
          phone: string | null
          tax_code: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          code: string
          contact_person?: string | null
          created_at?: string
          credit_limit?: number
          email?: string | null
          id?: string
          is_active?: boolean
          name: string
          partner_type: string
          payment_term_days?: number
          phone?: string | null
          tax_code?: string | null
          updated_at?: string
        }
        Update: {
          address?: string | null
          code?: string
          contact_person?: string | null
          created_at?: string
          credit_limit?: number
          email?: string | null
          id?: string
          is_active?: boolean
          name?: string
          partner_type?: string
          payment_term_days?: number
          phone?: string | null
          tax_code?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      payroll_lines: {
        Row: {
          allowance: number
          base_salary: number
          deductions: number
          employee_id: string
          id: string
          net_salary: number
          overtime_pay: number
          payroll_id: string
          work_days: number
        }
        ComputedFields: never
        Insert: {
          allowance?: number
          base_salary?: number
          deductions?: number
          employee_id: string
          id?: string
          net_salary?: number
          overtime_pay?: number
          payroll_id: string
          work_days?: number
        }
        Update: {
          allowance?: number
          base_salary?: number
          deductions?: number
          employee_id?: string
          id?: string
          net_salary?: number
          overtime_pay?: number
          payroll_id?: string
          work_days?: number
        }
        Relationships: [
          {
            foreignKeyName: "payroll_lines_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payroll_lines_payroll_id_fkey"
            columns: ["payroll_id"]
            isOneToOne: false
            referencedRelation: "payrolls"
            referencedColumns: ["id"]
          },
        ]
      }
      payrolls: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          branch_id: string
          created_at: string
          created_by: string | null
          id: string
          journal_entry_id: string | null
          payroll_no: string
          period_ym: string
          status: Database["public"]["Enums"]["doc_status"]
          total_deduction: number
          total_gross: number
          total_net: number
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          branch_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          journal_entry_id?: string | null
          payroll_no: string
          period_ym: string
          status?: Database["public"]["Enums"]["doc_status"]
          total_deduction?: number
          total_gross?: number
          total_net?: number
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          branch_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          journal_entry_id?: string | null
          payroll_no?: string
          period_ym?: string
          status?: Database["public"]["Enums"]["doc_status"]
          total_deduction?: number
          total_gross?: number
          total_net?: number
        }
        Relationships: [
          {
            foreignKeyName: "payrolls_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payrolls_journal_entry_id_fkey"
            columns: ["journal_entry_id"]
            isOneToOne: false
            referencedRelation: "journal_entries"
            referencedColumns: ["id"]
          },
        ]
      }
      permissions: {
        Row: {
          code: string
          description: string | null
          id: string
          module: string
        }
        ComputedFields: never
        Insert: {
          code: string
          description?: string | null
          id?: string
          module: string
        }
        Update: {
          code?: string
          description?: string | null
          id?: string
          module?: string
        }
        Relationships: []
      }
      production_orders: {
        Row: {
          bom_id: string
          branch_id: string
          completed_qty: number
          created_at: string
          created_by: string | null
          due_date: string | null
          finished_item_id: string
          id: string
          note: string | null
          order_date: string
          order_no: string
          planned_qty: number
          source_warehouse_id: string
          status: Database["public"]["Enums"]["doc_status"]
          target_warehouse_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          bom_id: string
          branch_id: string
          completed_qty?: number
          created_at?: string
          created_by?: string | null
          due_date?: string | null
          finished_item_id: string
          id?: string
          note?: string | null
          order_date?: string
          order_no: string
          planned_qty: number
          source_warehouse_id: string
          status?: Database["public"]["Enums"]["doc_status"]
          target_warehouse_id: string
          updated_at?: string
        }
        Update: {
          bom_id?: string
          branch_id?: string
          completed_qty?: number
          created_at?: string
          created_by?: string | null
          due_date?: string | null
          finished_item_id?: string
          id?: string
          note?: string | null
          order_date?: string
          order_no?: string
          planned_qty?: number
          source_warehouse_id?: string
          status?: Database["public"]["Enums"]["doc_status"]
          target_warehouse_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "production_orders_bom_id_fkey"
            columns: ["bom_id"]
            isOneToOne: false
            referencedRelation: "boms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "production_orders_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "production_orders_finished_item_id_fkey"
            columns: ["finished_item_id"]
            isOneToOne: false
            referencedRelation: "items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "production_orders_source_warehouse_id_fkey"
            columns: ["source_warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "production_orders_target_warehouse_id_fkey"
            columns: ["target_warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      production_order_lines: {
        Row: {
          bom_line_id: string
          id: string
          line_no: number
          material_item_id: string
          note: string | null
          production_order_id: string
          qty_per_output: number
          required_qty: number
          scrap_rate: number
        }
        ComputedFields: never
        Insert: {
          bom_line_id: string
          id?: string
          line_no: number
          material_item_id: string
          note?: string | null
          production_order_id: string
          qty_per_output: number
          required_qty: number
          scrap_rate?: number
        }
        Update: {
          bom_line_id?: string
          id?: string
          line_no?: number
          material_item_id?: string
          note?: string | null
          production_order_id?: string
          qty_per_output?: number
          required_qty?: number
          scrap_rate?: number
        }
        Relationships: [
          {
            foreignKeyName: "production_order_lines_material_item_id_fkey"
            columns: ["material_item_id"]
            isOneToOne: false
            referencedRelation: "items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "production_order_lines_production_order_id_fkey"
            columns: ["production_order_id"]
            isOneToOne: false
            referencedRelation: "production_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      role_permissions: {
        Row: {
          permission_id: string
          role_id: string
        }
        ComputedFields: never
        Insert: {
          permission_id: string
          role_id: string
        }
        Update: {
          permission_id?: string
          role_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "role_permissions_permission_id_fkey"
            columns: ["permission_id"]
            isOneToOne: false
            referencedRelation: "permissions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "role_permissions_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["id"]
          },
        ]
      }
      roles: {
        Row: {
          code: string
          created_at: string
          description: string | null
          id: string
          is_system: boolean
          name: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          description?: string | null
          id?: string
          is_system?: boolean
          name: string
        }
        Update: {
          code?: string
          created_at?: string
          description?: string | null
          id?: string
          is_system?: boolean
          name?: string
        }
        Relationships: []
      }
      stock_ledger: {
        Row: {
          amount: number
          branch_id: string
          created_by: string | null
          doc_no: string
          doc_type: string
          document_id: string
          document_line_id: string | null
          id: number
          is_reversal: boolean
          item_id: string
          lot_no: string
          posted_at: string
          qty_in: number
          qty_out: number
          reversal_of_doc_id: string | null
          txn_date: string
          unit_cost: number
          warehouse_id: string
        }
        ComputedFields: never
        Insert: {
          amount?: number
          branch_id: string
          created_by?: string | null
          doc_no: string
          doc_type: string
          document_id: string
          document_line_id?: string | null
          id?: number
          is_reversal?: boolean
          item_id: string
          lot_no?: string
          posted_at?: string
          qty_in?: number
          qty_out?: number
          reversal_of_doc_id?: string | null
          txn_date: string
          unit_cost?: number
          warehouse_id: string
        }
        Update: {
          amount?: number
          branch_id?: string
          created_by?: string | null
          doc_no?: string
          doc_type?: string
          document_id?: string
          document_line_id?: string | null
          id?: number
          is_reversal?: boolean
          item_id?: string
          lot_no?: string
          posted_at?: string
          qty_in?: number
          qty_out?: number
          reversal_of_doc_id?: string | null
          txn_date?: string
          unit_cost?: number
          warehouse_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_ledger_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_ledger_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "inventory_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_ledger_document_line_id_fkey"
            columns: ["document_line_id"]
            isOneToOne: false
            referencedRelation: "inventory_document_lines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_ledger_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_ledger_reversal_of_doc_id_fkey"
            columns: ["reversal_of_doc_id"]
            isOneToOne: false
            referencedRelation: "inventory_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_ledger_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      user_profiles: {
        Row: {
          branch_id: string | null
          created_at: string
          department: string | null
          email: string
          employee_code: string | null
          full_name: string
          id: string
          is_active: boolean
          role_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          branch_id?: string | null
          created_at?: string
          department?: string | null
          email: string
          employee_code?: string | null
          full_name: string
          id: string
          is_active?: boolean
          role_id?: string | null
          updated_at?: string
        }
        Update: {
          branch_id?: string | null
          created_at?: string
          department?: string | null
          email?: string
          employee_code?: string | null
          full_name?: string
          id?: string
          is_active?: boolean
          role_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_profiles_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_profiles_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["id"]
          },
        ]
      }
      warehouses: {
        Row: {
          address: string | null
          branch_id: string
          code: string
          created_at: string
          id: string
          is_active: boolean
          name: string
          updated_at: string
          wh_type: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          branch_id: string
          code: string
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          updated_at?: string
          wh_type?: string
        }
        Update: {
          address?: string | null
          branch_id?: string
          code?: string
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          updated_at?: string
          wh_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "warehouses_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      v_account_balances: {
        Row: {
          account_code: string | null
          account_group: string | null
          account_name: string | null
          balance: number | null
          branch_id: string | null
          normal_side: string | null
          total_credit: number | null
          total_debit: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "journal_entries_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
        ]
      }
      v_partner_balances: {
        Row: {
          account_code: string | null
          branch_id: string | null
          net_balance: number | null
          partner_code: string | null
          partner_id: string | null
          partner_name: string | null
          partner_type: string | null
          total_credit: number | null
          total_debit: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "journal_entries_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journal_lines_account_code_fkey"
            columns: ["account_code"]
            isOneToOne: false
            referencedRelation: "chart_of_accounts"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "journal_lines_account_code_fkey"
            columns: ["account_code"]
            isOneToOne: false
            referencedRelation: "v_account_balances"
            referencedColumns: ["account_code"]
          },
        ]
      }
      v_stock_balance: {
        Row: {
          avg_unit_cost: number | null
          branch_id: string | null
          item_code: string | null
          item_id: string | null
          item_name: string | null
          last_txn_date: string | null
          lot_no: string | null
          qty_on_hand: number | null
          stock_value: number | null
          unit: string | null
          warehouse_code: string | null
          warehouse_id: string | null
          warehouse_name: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "stock_ledger_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_ledger_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_ledger_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      act_approval_step: {
        Args: {
          p_comment?: string | null
          p_decision: string
          p_request_id: string
        }
        Returns: undefined
      }
      cancel_approval_request: {
        Args: { p_request_id: string }
        Returns: undefined
      }
      save_approval_request: {
        Args: {
          p_branch_id: string
          p_content: string | null
          p_due_date: string | null
          p_estimated_amount: number | null
          p_ref_doc_id: string | null
          p_ref_doc_type: string | null
          p_request_id: string | null
          p_request_no: string
          p_request_type: string
          p_steps: Json
          p_title: string
        }
        Returns: string
      }
      submit_approval_request: {
        Args: { p_request_id: string }
        Returns: undefined
      }
      approve_commercial_document: {
        Args: { p_document_id: string }
        Returns: undefined
      }
      approve_production_order: {
        Args: { p_order_id: string }
        Returns: undefined
      }
      approve_inventory_document: {
        Args: { p_document_id: string }
        Returns: undefined
      }
      approve_journal_entry: {
        Args: { p_entry_id: string }
        Returns: undefined
      }
      cancel_inventory_document: {
        Args: { p_document_id: string; p_reason?: string }
        Returns: undefined
      }
      cancel_commercial_document: {
        Args: { p_document_id: string; p_reason?: string }
        Returns: undefined
      }
      cancel_production_order: {
        Args: { p_order_id: string; p_reason?: string }
        Returns: undefined
      }
      cancel_journal_entry: {
        Args: { p_entry_id: string; p_reason?: string }
        Returns: string
      }
      save_journal_entry: {
        Args: {
          p_entry_date: string
          p_entry_id: string | null
          p_entry_no: string
          p_entry_type: string
          p_description: string
          p_lines: Json
        }
        Returns: string
      }
      create_next_commercial_document: {
        Args: { p_source_id: string }
        Returns: string
      }
      save_commercial_document: {
        Args: {
          p_doc_date: string
          p_doc_no: string
          p_doc_type: string
          p_document_id: string | null
          p_due_date: string | null
          p_flow: string
          p_lines: Json
          p_note: string | null
          p_partner_id: string
          p_warehouse_id: string | null
        }
        Returns: string
      }
      save_production_order: {
        Args: {
          p_bom_id: string
          p_finished_item_id: string
          p_lines: Json
          p_note: string | null
          p_order_date: string
          p_order_id: string | null
          p_order_no: string
          p_planned_qty: number
          p_source_warehouse_id: string
          p_target_warehouse_id: string
        }
        Returns: string
      }
    }
    Enums: {
      doc_status: "DRAFT" | "APPROVED" | "CANCELLED"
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
    Enums: {
      doc_status: ["DRAFT", "APPROVED", "CANCELLED"],
    },
  },
} as const
