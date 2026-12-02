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
    PostgrestVersion: "14.17"
  }
  public: {
    Tables: {
      account_approvals: {
        Row: {
          created_at: string
          email: string | null
          name: string | null
          notified_at: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          reviewed_by_email: string | null
          status: Database["public"]["Enums"]["account_status"]
          user_id: string
        }
        Insert: {
          created_at?: string
          email?: string | null
          name?: string | null
          notified_at?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          reviewed_by_email?: string | null
          status?: Database["public"]["Enums"]["account_status"]
          user_id: string
        }
        Update: {
          created_at?: string
          email?: string | null
          name?: string | null
          notified_at?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          reviewed_by_email?: string | null
          status?: Database["public"]["Enums"]["account_status"]
          user_id?: string
        }
        Relationships: []
      }
      activity_logs: {
        Row: {
          action: string
          actor_email: string | null
          created_at: string
          description: string
          entity: string
          entity_id: string | null
          id: string
          level: string
          user_id: string | null
          workspace_id: string | null
        }
        Insert: {
          action: string
          actor_email?: string | null
          created_at?: string
          description: string
          entity: string
          entity_id?: string | null
          id?: string
          level?: string
          user_id?: string | null
          workspace_id?: string | null
        }
        Update: {
          action?: string
          actor_email?: string | null
          created_at?: string
          description?: string
          entity?: string
          entity_id?: string | null
          id?: string
          level?: string
          user_id?: string | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      client_approval_links: {
        Row: {
          client_id: string
          created_at: string
          created_by: string
          id: string
          last_used_at: string | null
          revoked_at: string | null
          token_hash: string
          workspace_id: string
        }
        Insert: {
          client_id: string
          created_at?: string
          created_by: string
          id?: string
          last_used_at?: string | null
          revoked_at?: string | null
          token_hash: string
          workspace_id: string
        }
        Update: {
          client_id?: string
          created_at?: string
          created_by?: string
          id?: string
          last_used_at?: string | null
          revoked_at?: string | null
          token_hash?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_approval_links_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_approval_links_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      clients: {
        Row: {
          created_at: string
          id: string
          logo_url: string | null
          name: string
          status: string
          updated_at: string
          workspace_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          logo_url?: string | null
          name: string
          status?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          id?: string
          logo_url?: string | null
          name?: string
          status?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "clients_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      instagram_account_access: {
        Row: {
          account_id: string
          created_at: string
          member_id: string
        }
        Insert: {
          account_id: string
          created_at?: string
          member_id: string
        }
        Update: {
          account_id?: string
          created_at?: string
          member_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "instagram_account_access_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "instagram_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "instagram_account_access_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "workspace_members"
            referencedColumns: ["id"]
          },
        ]
      }
      instagram_account_secrets: {
        Row: {
          access_token: string
          account_id: string
          facebook_page_token: string | null
          refresh_token: string | null
          updated_at: string
        }
        Insert: {
          access_token: string
          account_id: string
          facebook_page_token?: string | null
          refresh_token?: string | null
          updated_at?: string
        }
        Update: {
          access_token?: string
          account_id?: string
          facebook_page_token?: string | null
          refresh_token?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "instagram_account_secrets_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: true
            referencedRelation: "instagram_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      instagram_accounts: {
        Row: {
          auth_provider: string
          client_id: string | null
          connected_at: string
          connection_status: Database["public"]["Enums"]["connection_status"]
          created_at: string
          facebook_page_id: string | null
          facebook_page_name: string | null
          followers_count: number | null
          insights: Json | null
          insights_updated_at: string | null
          media_count: number | null
          id: string
          instagram_user_id: string | null
          last_sync_at: string | null
          name: string | null
          permissions: string[]
          profile_picture: string | null
          token_expires_at: string | null
          updated_at: string
          username: string
          workspace_id: string
        }
        Insert: {
          auth_provider?: string
          client_id?: string | null
          connected_at?: string
          connection_status?: Database["public"]["Enums"]["connection_status"]
          created_at?: string
          facebook_page_id?: string | null
          facebook_page_name?: string | null
          followers_count?: number | null
          insights?: Json | null
          insights_updated_at?: string | null
          media_count?: number | null
          id?: string
          instagram_user_id?: string | null
          last_sync_at?: string | null
          name?: string | null
          permissions?: string[]
          profile_picture?: string | null
          token_expires_at?: string | null
          updated_at?: string
          username: string
          workspace_id: string
        }
        Update: {
          auth_provider?: string
          client_id?: string | null
          connected_at?: string
          connection_status?: Database["public"]["Enums"]["connection_status"]
          created_at?: string
          facebook_page_id?: string | null
          facebook_page_name?: string | null
          followers_count?: number | null
          insights?: Json | null
          insights_updated_at?: string | null
          media_count?: number | null
          id?: string
          instagram_user_id?: string | null
          last_sync_at?: string | null
          name?: string | null
          permissions?: string[]
          profile_picture?: string | null
          token_expires_at?: string | null
          updated_at?: string
          username?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "instagram_accounts_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "instagram_accounts_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      media_assets: {
        Row: {
          created_at: string
          id: string
          media_type: string
          name: string
          size_bytes: number | null
          storage_path: string | null
          url: string
          user_id: string
          workspace_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          media_type?: string
          name: string
          size_bytes?: number | null
          storage_path?: string | null
          url: string
          user_id: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          id?: string
          media_type?: string
          name?: string
          size_bytes?: number | null
          storage_path?: string | null
          url?: string
          user_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "media_assets_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      meta_oauth_states: {
        Row: {
          client_id: string
          created_at: string
          expires_at: string
          nonce: string
          used_at: string | null
          user_id: string
          workspace_id: string
        }
        Insert: {
          client_id: string
          created_at?: string
          expires_at: string
          nonce: string
          used_at?: string | null
          user_id: string
          workspace_id: string
        }
        Update: {
          client_id?: string
          created_at?: string
          expires_at?: string
          nonce?: string
          used_at?: string | null
          user_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "meta_oauth_states_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meta_oauth_states_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      meta_pending_connections: {
        Row: {
          accounts: Json
          auth_provider: string
          client_id: string
          created_at: string
          expires_at: string
          nonce: string
          permissions: string[]
          token_expires_at: string | null
          user_id: string
          user_token: string
          workspace_id: string
        }
        Insert: {
          accounts?: Json
          auth_provider?: string
          client_id: string
          created_at?: string
          expires_at: string
          nonce: string
          permissions?: string[]
          token_expires_at?: string | null
          user_id: string
          user_token: string
          workspace_id: string
        }
        Update: {
          accounts?: Json
          auth_provider?: string
          client_id?: string
          created_at?: string
          expires_at?: string
          nonce?: string
          permissions?: string[]
          token_expires_at?: string | null
          user_id?: string
          user_token?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "meta_pending_connections_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meta_pending_connections_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_preferences: {
        Row: {
          email_approval: boolean
          email_change_request: boolean
          email_failed: boolean
          email_published: boolean
          email_submission: boolean
          inapp_approval: boolean
          inapp_change_request: boolean
          inapp_failed: boolean
          inapp_published: boolean
          inapp_submission: boolean
          updated_at: string
          user_id: string
        }
        Insert: {
          email_approval?: boolean
          email_change_request?: boolean
          email_failed?: boolean
          email_published?: boolean
          email_submission?: boolean
          inapp_approval?: boolean
          inapp_change_request?: boolean
          inapp_failed?: boolean
          inapp_published?: boolean
          inapp_submission?: boolean
          updated_at?: string
          user_id: string
        }
        Update: {
          email_approval?: boolean
          email_change_request?: boolean
          email_failed?: boolean
          email_published?: boolean
          email_submission?: boolean
          inapp_approval?: boolean
          inapp_change_request?: boolean
          inapp_failed?: boolean
          inapp_published?: boolean
          inapp_submission?: boolean
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      notifications: {
        Row: {
          actor_name: string | null
          body: string
          created_at: string
          id: string
          kind: string
          post_id: string | null
          read_at: string | null
          title: string
          user_id: string
          workspace_id: string
        }
        Insert: {
          actor_name?: string | null
          body?: string
          created_at?: string
          id?: string
          kind: string
          post_id?: string | null
          read_at?: string | null
          title: string
          user_id: string
          workspace_id: string
        }
        Update: {
          actor_name?: string | null
          body?: string
          created_at?: string
          id?: string
          kind?: string
          post_id?: string | null
          read_at?: string | null
          title?: string
          user_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      post_comments: {
        Row: {
          author_name: string | null
          body: string
          created_at: string
          id: string
          is_external: boolean
          kind: Database["public"]["Enums"]["post_comment_kind"]
          post_id: string
          user_id: string
          workspace_id: string
        }
        Insert: {
          author_name?: string | null
          body?: string
          created_at?: string
          id?: string
          is_external?: boolean
          kind?: Database["public"]["Enums"]["post_comment_kind"]
          post_id: string
          user_id: string
          workspace_id: string
        }
        Update: {
          author_name?: string | null
          body?: string
          created_at?: string
          id?: string
          is_external?: boolean
          kind?: Database["public"]["Enums"]["post_comment_kind"]
          post_id?: string
          user_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "post_comments_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "post_comments_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      post_media: {
        Row: {
          created_at: string
          id: string
          media_type: string
          media_url: string
          position: number
          post_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          media_type?: string
          media_url: string
          position?: number
          post_id: string
        }
        Update: {
          created_at?: string
          id?: string
          media_type?: string
          media_url?: string
          position?: number
          post_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "post_media_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
        ]
      }
      post_versions: {
        Row: {
          author_name: string | null
          caption: string
          created_at: string
          hashtags: string | null
          id: string
          label: string | null
          location_id: string | null
          location_name: string | null
          media: Json
          post_id: string
          post_type: Database["public"]["Enums"]["post_type"]
          publish_to_facebook: boolean
          scheduled_at: string | null
          timezone: string
          user_id: string
          workspace_id: string
        }
        Insert: {
          author_name?: string | null
          caption?: string
          created_at?: string
          hashtags?: string | null
          id?: string
          label?: string | null
          location_id?: string | null
          location_name?: string | null
          media?: Json
          post_id: string
          post_type?: Database["public"]["Enums"]["post_type"]
          publish_to_facebook?: boolean
          scheduled_at?: string | null
          timezone?: string
          user_id: string
          workspace_id: string
        }
        Update: {
          author_name?: string | null
          caption?: string
          created_at?: string
          hashtags?: string | null
          id?: string
          label?: string | null
          location_id?: string | null
          location_name?: string | null
          media?: Json
          post_id?: string
          post_type?: Database["public"]["Enums"]["post_type"]
          publish_to_facebook?: boolean
          scheduled_at?: string | null
          timezone?: string
          user_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "post_versions_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "post_versions_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      posts: {
        Row: {
          approval_requested_at: string | null
          approval_reviewed_at: string | null
          approval_reviewed_by: string | null
          approval_status: Database["public"]["Enums"]["approval_status"]
          caption: string
          created_at: string
          error_message: string | null
          facebook_error: string | null
          facebook_post_id: string | null
          hashtags: string | null
          id: string
          instagram_account_id: string | null
          instagram_media_id: string | null
          location_id: string | null
          location_name: string | null
          post_type: Database["public"]["Enums"]["post_type"]
          publish_to_facebook: boolean
          published_at: string | null
          scheduled_at: string | null
          status: Database["public"]["Enums"]["post_status"]
          timezone: string
          updated_at: string
          user_id: string
          workspace_id: string
        }
        Insert: {
          approval_requested_at?: string | null
          approval_reviewed_at?: string | null
          approval_reviewed_by?: string | null
          approval_status?: Database["public"]["Enums"]["approval_status"]
          caption?: string
          created_at?: string
          error_message?: string | null
          facebook_error?: string | null
          facebook_post_id?: string | null
          hashtags?: string | null
          id?: string
          instagram_account_id?: string | null
          instagram_media_id?: string | null
          location_id?: string | null
          location_name?: string | null
          post_type?: Database["public"]["Enums"]["post_type"]
          publish_to_facebook?: boolean
          published_at?: string | null
          scheduled_at?: string | null
          status?: Database["public"]["Enums"]["post_status"]
          timezone?: string
          updated_at?: string
          user_id: string
          workspace_id: string
        }
        Update: {
          approval_requested_at?: string | null
          approval_reviewed_at?: string | null
          approval_reviewed_by?: string | null
          approval_status?: Database["public"]["Enums"]["approval_status"]
          caption?: string
          created_at?: string
          error_message?: string | null
          facebook_error?: string | null
          facebook_post_id?: string | null
          hashtags?: string | null
          id?: string
          instagram_account_id?: string | null
          instagram_media_id?: string | null
          location_id?: string | null
          location_name?: string | null
          post_type?: Database["public"]["Enums"]["post_type"]
          publish_to_facebook?: boolean
          published_at?: string | null
          scheduled_at?: string | null
          status?: Database["public"]["Enums"]["post_status"]
          timezone?: string
          updated_at?: string
          user_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "posts_instagram_account_id_fkey"
            columns: ["instagram_account_id"]
            isOneToOne: false
            referencedRelation: "instagram_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "posts_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          email: string | null
          id: string
          name: string | null
          timezone: string
        }
        Insert: {
          avatar_url?: string | null
          created_at?: string
          email?: string | null
          id: string
          name?: string | null
          timezone?: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          email?: string | null
          id?: string
          name?: string | null
          timezone?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      workspace_invitations: {
        Row: {
          accepted_at: string | null
          created_at: string
          email: string
          expires_at: string
          id: string
          invited_by: string
          revoked_at: string | null
          role: Database["public"]["Enums"]["member_role"]
          token_hash: string
          workspace_id: string
        }
        Insert: {
          accepted_at?: string | null
          created_at?: string
          email: string
          expires_at?: string
          id?: string
          invited_by: string
          revoked_at?: string | null
          role?: Database["public"]["Enums"]["member_role"]
          token_hash: string
          workspace_id: string
        }
        Update: {
          accepted_at?: string | null
          created_at?: string
          email?: string
          expires_at?: string
          id?: string
          invited_by?: string
          revoked_at?: string | null
          role?: Database["public"]["Enums"]["member_role"]
          token_hash?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspace_invitations_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      workspace_members: {
        Row: {
          created_at: string
          email: string | null
          id: string
          name: string | null
          role: Database["public"]["Enums"]["member_role"]
          status: string
          user_id: string
          workspace_id: string
        }
        Insert: {
          created_at?: string
          email?: string | null
          id?: string
          name?: string | null
          role?: Database["public"]["Enums"]["member_role"]
          status?: string
          user_id: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          email?: string | null
          id?: string
          name?: string | null
          role?: Database["public"]["Enums"]["member_role"]
          status?: string
          user_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspace_members_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      workspaces: {
        Row: {
          created_at: string
          id: string
          name: string
          owner_id: string
          timezone: string
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
          owner_id: string
          timezone?: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          owner_id?: string
          timezone?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      accept_invitation: { Args: { _token: string }; Returns: string }
      bootstrap_workspace: {
        Args: { _email?: string; _name?: string }
        Returns: string
      }
      can_access_instagram_account: {
        Args: { _account_id: string; _user_id: string }
        Returns: boolean
      }
      can_access_post_account: {
        Args: {
          _account_id: string
          _author_id: string
          _status: Database["public"]["Enums"]["post_status"]
          _user_id: string
          _workspace_id: string
        }
        Returns: boolean
      }
      create_approval_link: {
        Args: { _client_id: string; _token_hash: string }
        Returns: undefined
      }
      create_invitation: {
        Args: {
          _email: string
          _role: Database["public"]["Enums"]["member_role"]
          _token_hash: string
        }
        Returns: string
      }
      create_organization: { Args: { _name: string }; Returns: string }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      has_workspace_role: {
        Args: {
          _role: Database["public"]["Enums"]["member_role"]
          _user_id: string
          _workspace_id: string
        }
        Returns: boolean
      }
      is_approved: { Args: { _user_id: string }; Returns: boolean }
      is_platform_admin: { Args: { _user_id: string }; Returns: boolean }
      is_workspace_member: {
        Args: { _user_id: string; _workspace_id: string }
        Returns: boolean
      }
      remove_member: { Args: { _member_id: string }; Returns: undefined }
      request_account_access: {
        Args: never
        Returns: Database["public"]["Enums"]["account_status"]
      }
      review_account: {
        Args: {
          _status: Database["public"]["Enums"]["account_status"]
          _user_id: string
        }
        Returns: undefined
      }
      revoke_approval_link: { Args: { _client_id: string }; Returns: undefined }
      revoke_invitation: { Args: { _id: string }; Returns: undefined }
      set_instagram_account_access: {
        Args: { _account_ids: string[]; _member_id: string }
        Returns: undefined
      }
      set_member_role: {
        Args: {
          _member_id: string
          _role: Database["public"]["Enums"]["member_role"]
        }
        Returns: undefined
      }
      set_member_status: {
        Args: { _member_id: string; _status: string }
        Returns: undefined
      }
      wants_inapp: {
        Args: { _kind: string; _user_id: string }
        Returns: boolean
      }
    }
    Enums: {
      account_status: "pending" | "approved" | "rejected"
      app_role: "admin" | "user"
      approval_status:
        | "not_required"
        | "pending"
        | "approved"
        | "changes_requested"
      connection_status: "connected" | "expired" | "disconnected" | "error"
      member_role: "admin" | "editor" | "viewer"
      post_comment_kind:
        | "comment"
        | "approval"
        | "change_request"
        | "submission"
      post_status: "draft" | "scheduled" | "processing" | "published" | "failed"
      post_type: "post" | "carousel" | "reel" | "story"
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
      account_status: ["pending", "approved", "rejected"],
      app_role: ["admin", "user"],
      approval_status: [
        "not_required",
        "pending",
        "approved",
        "changes_requested",
      ],
      connection_status: ["connected", "expired", "disconnected", "error"],
      member_role: ["admin", "editor", "viewer"],
      post_comment_kind: [
        "comment",
        "approval",
        "change_request",
        "submission",
      ],
      post_status: ["draft", "scheduled", "processing", "published", "failed"],
      post_type: ["post", "carousel", "reel", "story"],
    },
  },
} as const
