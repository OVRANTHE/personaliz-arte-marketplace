export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18";
  };
  public: {
    Tables: {
      categories: {
        Row: {
          active: boolean;
          created_at: string;
          description: string;
          id: number;
          image_path: string;
          name: string;
          position: number;
          slug: string;
          updated_at: string;
        };
        Insert: {
          active?: boolean;
          created_at?: string;
          description?: string;
          id?: number;
          image_path?: string;
          name: string;
          position?: number;
          slug?: string;
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          created_at?: string;
          description?: string;
          id?: number;
          image_path?: string;
          name?: string;
          position?: number;
          slug?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      coupon_redemptions: {
        Row: {
          coupon_id: number;
          created_at: string;
          customer_email: string;
          discount: number;
          id: number;
          order_id: string;
        };
        Insert: {
          coupon_id: number;
          created_at?: string;
          customer_email: string;
          discount?: number;
          id?: number;
          order_id: string;
        };
        Update: {
          coupon_id?: number;
          created_at?: string;
          customer_email?: string;
          discount?: number;
          id?: number;
          order_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "coupon_redemptions_coupon_id_fkey";
            columns: ["coupon_id"];
            isOneToOne: false;
            referencedRelation: "coupons";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "coupon_redemptions_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: true;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
        ];
      };
      coupons: {
        Row: {
          active: boolean;
          code: string;
          created_at: string;
          description: string;
          ends_at: string | null;
          id: number;
          max_discount: number | null;
          min_subtotal: number;
          per_customer_limit: number | null;
          starts_at: string | null;
          type: Database["public"]["Enums"]["coupon_type"];
          updated_at: string;
          usage_count: number;
          usage_limit: number | null;
          value: number;
        };
        Insert: {
          active?: boolean;
          code: string;
          created_at?: string;
          description?: string;
          ends_at?: string | null;
          id?: number;
          max_discount?: number | null;
          min_subtotal?: number;
          per_customer_limit?: number | null;
          starts_at?: string | null;
          type: Database["public"]["Enums"]["coupon_type"];
          updated_at?: string;
          usage_count?: number;
          usage_limit?: number | null;
          value?: number;
        };
        Update: {
          active?: boolean;
          code?: string;
          created_at?: string;
          description?: string;
          ends_at?: string | null;
          id?: number;
          max_discount?: number | null;
          min_subtotal?: number;
          per_customer_limit?: number | null;
          starts_at?: string | null;
          type?: Database["public"]["Enums"]["coupon_type"];
          updated_at?: string;
          usage_count?: number;
          usage_limit?: number | null;
          value?: number;
        };
        Relationships: [];
      };
      customer_addresses: {
        Row: {
          city: string;
          complement: string;
          created_at: string;
          customer_id: string;
          id: string;
          is_default: boolean;
          label: string;
          neighborhood: string;
          number: string;
          recipient: string;
          state: string;
          street: string;
          zipcode: string;
        };
        Insert: {
          city: string;
          complement?: string;
          created_at?: string;
          customer_id: string;
          id?: string;
          is_default?: boolean;
          label?: string;
          neighborhood: string;
          number: string;
          recipient: string;
          state: string;
          street: string;
          zipcode: string;
        };
        Update: {
          city?: string;
          complement?: string;
          created_at?: string;
          customer_id?: string;
          id?: string;
          is_default?: boolean;
          label?: string;
          neighborhood?: string;
          number?: string;
          recipient?: string;
          state?: string;
          street?: string;
          zipcode?: string;
        };
        Relationships: [
          {
            foreignKeyName: "customer_addresses_customer_id_fkey";
            columns: ["customer_id"];
            isOneToOne: false;
            referencedRelation: "customers";
            referencedColumns: ["id"];
          },
        ];
      };
      customers: {
        Row: {
          created_at: string;
          document: string;
          email: string;
          id: string;
          marketing_opt_in: boolean;
          name: string;
          phone: string;
          updated_at: string;
          user_id: string | null;
        };
        Insert: {
          created_at?: string;
          document?: string;
          email: string;
          id?: string;
          marketing_opt_in?: boolean;
          name?: string;
          phone?: string;
          updated_at?: string;
          user_id?: string | null;
        };
        Update: {
          created_at?: string;
          document?: string;
          email?: string;
          id?: string;
          marketing_opt_in?: boolean;
          name?: string;
          phone?: string;
          updated_at?: string;
          user_id?: string | null;
        };
        Relationships: [];
      };
      order_events: {
        Row: {
          created_at: string;
          created_by: string | null;
          id: number;
          message: string;
          order_id: string;
          status: Database["public"]["Enums"]["order_status"] | null;
          visible_to_customer: boolean;
        };
        Insert: {
          created_at?: string;
          created_by?: string | null;
          id?: number;
          message: string;
          order_id: string;
          status?: Database["public"]["Enums"]["order_status"] | null;
          visible_to_customer?: boolean;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          id?: number;
          message?: string;
          order_id?: string;
          status?: Database["public"]["Enums"]["order_status"] | null;
          visible_to_customer?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: "order_events_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
        ];
      };
      order_items: {
        Row: {
          created_at: string;
          id: number;
          image: string;
          name: string;
          order_id: string;
          personalization_id: string | null;
          personalization_text: string;
          product_id: number | null;
          quantity: number;
          sku: string;
          total: number;
          unit_price: number;
        };
        Insert: {
          created_at?: string;
          id?: number;
          image?: string;
          name: string;
          order_id: string;
          personalization_id?: string | null;
          personalization_text?: string;
          product_id?: number | null;
          quantity: number;
          sku?: string;
          total: number;
          unit_price: number;
        };
        Update: {
          created_at?: string;
          id?: number;
          image?: string;
          name?: string;
          order_id?: string;
          personalization_id?: string | null;
          personalization_text?: string;
          product_id?: number | null;
          quantity?: number;
          sku?: string;
          total?: number;
          unit_price?: number;
        };
        Relationships: [
          {
            foreignKeyName: "order_items_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_items_personalization_id_fkey";
            columns: ["personalization_id"];
            isOneToOne: false;
            referencedRelation: "personalizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_items_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
        ];
      };
      orders: {
        Row: {
          admin_note: string;
          cancelled_at: string | null;
          coupon_code: string | null;
          coupon_id: number | null;
          created_at: string;
          customer_document: string;
          customer_email: string;
          customer_id: string | null;
          customer_name: string;
          customer_phone: string;
          delivered_at: string | null;
          discount: number;
          expires_at: string | null;
          id: string;
          note: string;
          number: string;
          paid_at: string | null;
          payment_method: Database["public"]["Enums"]["payment_method"] | null;
          payment_status: Database["public"]["Enums"]["payment_status"];
          public_token: string;
          shipped_at: string | null;
          shipping: number;
          shipping_address: Json | null;
          shipping_method: Database["public"]["Enums"]["shipping_method"];
          status: Database["public"]["Enums"]["order_status"];
          stock_reserved: boolean;
          subtotal: number;
          total: number;
          tracking_code: string;
          updated_at: string;
          user_id: string | null;
        };
        Insert: {
          admin_note?: string;
          cancelled_at?: string | null;
          coupon_code?: string | null;
          coupon_id?: number | null;
          created_at?: string;
          customer_document?: string;
          customer_email: string;
          customer_id?: string | null;
          customer_name: string;
          customer_phone: string;
          delivered_at?: string | null;
          discount?: number;
          expires_at?: string | null;
          id?: string;
          note?: string;
          number?: string;
          paid_at?: string | null;
          payment_method?: Database["public"]["Enums"]["payment_method"] | null;
          payment_status?: Database["public"]["Enums"]["payment_status"];
          public_token?: string;
          shipped_at?: string | null;
          shipping?: number;
          shipping_address?: Json | null;
          shipping_method?: Database["public"]["Enums"]["shipping_method"];
          status?: Database["public"]["Enums"]["order_status"];
          stock_reserved?: boolean;
          subtotal: number;
          total: number;
          tracking_code?: string;
          updated_at?: string;
          user_id?: string | null;
        };
        Update: {
          admin_note?: string;
          cancelled_at?: string | null;
          coupon_code?: string | null;
          coupon_id?: number | null;
          created_at?: string;
          customer_document?: string;
          customer_email?: string;
          customer_id?: string | null;
          customer_name?: string;
          customer_phone?: string;
          delivered_at?: string | null;
          discount?: number;
          expires_at?: string | null;
          id?: string;
          note?: string;
          number?: string;
          paid_at?: string | null;
          payment_method?: Database["public"]["Enums"]["payment_method"] | null;
          payment_status?: Database["public"]["Enums"]["payment_status"];
          public_token?: string;
          shipped_at?: string | null;
          shipping?: number;
          shipping_address?: Json | null;
          shipping_method?: Database["public"]["Enums"]["shipping_method"];
          status?: Database["public"]["Enums"]["order_status"];
          stock_reserved?: boolean;
          subtotal?: number;
          total?: number;
          tracking_code?: string;
          updated_at?: string;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "orders_coupon_id_fkey";
            columns: ["coupon_id"];
            isOneToOne: false;
            referencedRelation: "coupons";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "orders_customer_id_fkey";
            columns: ["customer_id"];
            isOneToOne: false;
            referencedRelation: "customers";
            referencedColumns: ["id"];
          },
        ];
      };
      payment_notifications: {
        Row: {
          action: string;
          id: number;
          order_id: string | null;
          processed_at: string | null;
          provider: string;
          received_at: string;
          request_id: string;
          resource_id: string;
          result: string;
          signature_valid: boolean;
          topic: string;
        };
        Insert: {
          action?: string;
          id?: never;
          order_id?: string | null;
          processed_at?: string | null;
          provider?: string;
          received_at?: string;
          request_id?: string;
          resource_id?: string;
          result?: string;
          signature_valid?: boolean;
          topic?: string;
        };
        Update: {
          action?: string;
          id?: never;
          order_id?: string | null;
          processed_at?: string | null;
          provider?: string;
          received_at?: string;
          request_id?: string;
          resource_id?: string;
          result?: string;
          signature_valid?: boolean;
          topic?: string;
        };
        Relationships: [
          {
            foreignKeyName: "payment_notifications_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
        ];
      };
      payment_refunds: {
        Row: {
          amount: number;
          created_at: string;
          created_by: string | null;
          id: number;
          order_id: string;
          payment_id: string;
          provider_refund_id: string | null;
          reason: string;
          status: string;
        };
        Insert: {
          amount: number;
          created_at?: string;
          created_by?: string | null;
          id?: never;
          order_id: string;
          payment_id: string;
          provider_refund_id?: string | null;
          reason?: string;
          status?: string;
        };
        Update: {
          amount?: number;
          created_at?: string;
          created_by?: string | null;
          id?: never;
          order_id?: string;
          payment_id?: string;
          provider_refund_id?: string | null;
          reason?: string;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "payment_refunds_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payment_refunds_payment_id_fkey";
            columns: ["payment_id"];
            isOneToOne: false;
            referencedRelation: "payments";
            referencedColumns: ["id"];
          },
        ];
      };
      payments: {
        Row: {
          amount: number;
          approved_at: string | null;
          fee_amount: number | null;
          net_amount: number | null;
          payment_type: string;
          refunded_amount: number;
          card_brand: string | null;
          card_last_four: string | null;
          created_at: string;
          expires_at: string | null;
          id: string;
          installments: number;
          method: Database["public"]["Enums"]["payment_method"];
          order_id: string;
          pix_qr_code: string | null;
          pix_qr_code_base64: string | null;
          pix_ticket_url: string | null;
          provider: string;
          provider_payment_id: string;
          raw: Json;
          status: Database["public"]["Enums"]["payment_status"];
          status_detail: string;
          updated_at: string;
        };
        Insert: {
          amount: number;
          approved_at?: string | null;
          fee_amount?: number | null;
          net_amount?: number | null;
          payment_type?: string;
          refunded_amount?: number;
          card_brand?: string | null;
          card_last_four?: string | null;
          created_at?: string;
          expires_at?: string | null;
          id?: string;
          installments?: number;
          method: Database["public"]["Enums"]["payment_method"];
          order_id: string;
          pix_qr_code?: string | null;
          pix_qr_code_base64?: string | null;
          pix_ticket_url?: string | null;
          provider?: string;
          provider_payment_id: string;
          raw?: Json;
          status?: Database["public"]["Enums"]["payment_status"];
          status_detail?: string;
          updated_at?: string;
        };
        Update: {
          amount?: number;
          approved_at?: string | null;
          fee_amount?: number | null;
          net_amount?: number | null;
          payment_type?: string;
          refunded_amount?: number;
          card_brand?: string | null;
          card_last_four?: string | null;
          created_at?: string;
          expires_at?: string | null;
          id?: string;
          installments?: number;
          method?: Database["public"]["Enums"]["payment_method"];
          order_id?: string;
          pix_qr_code?: string | null;
          pix_qr_code_base64?: string | null;
          pix_ticket_url?: string | null;
          provider?: string;
          provider_payment_id?: string;
          raw?: Json;
          status?: Database["public"]["Enums"]["payment_status"];
          status_detail?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "payments_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
        ];
      };
      personalizations: {
        Row: {
          audio_path: string | null;
          created_at: string;
          id: string;
          image: string;
          instructions: string;
          point_x: number | null;
          point_y: number | null;
          product_id: number;
          product_name: string;
          reference_paths: string[];
        };
        Insert: {
          audio_path?: string | null;
          created_at?: string;
          id?: string;
          image: string;
          instructions?: string;
          point_x?: number | null;
          point_y?: number | null;
          product_id: number;
          product_name: string;
          reference_paths?: string[];
        };
        Update: {
          audio_path?: string | null;
          created_at?: string;
          id?: string;
          image?: string;
          instructions?: string;
          point_x?: number | null;
          point_y?: number | null;
          product_id?: number;
          product_name?: string;
          reference_paths?: string[];
        };
        Relationships: [
          {
            foreignKeyName: "personalizations_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
        ];
      };
      products: {
        Row: {
          allows_personalization: boolean;
          capacity: string;
          category: string;
          category_id: number | null;
          compare_at_price: number | null;
          cost_price: number | null;
          created_at: string;
          description: string;
          dimensions: string;
          featured: boolean;
          gallery_paths: string[];
          id: number;
          image: string;
          image_note: string;
          image_path: string;
          low_stock_threshold: number;
          name: string;
          price: number | null;
          published: boolean;
          sku: string | null;
          slug: string;
          specifications: Json;
          stock: number;
          track_stock: boolean;
          updated_at: string;
          weight_grams: number | null;
        };
        Insert: {
          allows_personalization?: boolean;
          capacity?: string;
          category: string;
          category_id?: number | null;
          compare_at_price?: number | null;
          cost_price?: number | null;
          created_at?: string;
          description: string;
          dimensions?: string;
          featured?: boolean;
          gallery_paths?: string[];
          id?: number;
          image?: string;
          image_note?: string;
          image_path?: string;
          low_stock_threshold?: number;
          name: string;
          price?: number | null;
          published?: boolean;
          sku?: string | null;
          slug?: string;
          specifications?: Json;
          stock?: number;
          track_stock?: boolean;
          updated_at?: string;
          weight_grams?: number | null;
        };
        Update: {
          allows_personalization?: boolean;
          capacity?: string;
          category?: string;
          category_id?: number | null;
          compare_at_price?: number | null;
          cost_price?: number | null;
          created_at?: string;
          description?: string;
          dimensions?: string;
          featured?: boolean;
          gallery_paths?: string[];
          id?: number;
          image?: string;
          image_note?: string;
          image_path?: string;
          low_stock_threshold?: number;
          name?: string;
          price?: number | null;
          published?: boolean;
          sku?: string | null;
          slug?: string;
          specifications?: Json;
          stock?: number;
          track_stock?: boolean;
          updated_at?: string;
          weight_grams?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "products_category_id_fkey";
            columns: ["category_id"];
            isOneToOne: false;
            referencedRelation: "categories";
            referencedColumns: ["id"];
          },
        ];
      };
      stock_movements: {
        Row: {
          balance_after: number;
          created_at: string;
          created_by: string | null;
          id: number;
          order_id: string | null;
          product_id: number;
          quantity: number;
          reason: string;
          type: Database["public"]["Enums"]["stock_movement_type"];
        };
        Insert: {
          balance_after: number;
          created_at?: string;
          created_by?: string | null;
          id?: number;
          order_id?: string | null;
          product_id: number;
          quantity: number;
          reason?: string;
          type: Database["public"]["Enums"]["stock_movement_type"];
        };
        Update: {
          balance_after?: number;
          created_at?: string;
          created_by?: string | null;
          id?: number;
          order_id?: string | null;
          product_id?: number;
          quantity?: number;
          reason?: string;
          type?: Database["public"]["Enums"]["stock_movement_type"];
        };
        Relationships: [
          {
            foreignKeyName: "stock_movements_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "stock_movements_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
        ];
      };
      analytics_events: {
        Row: {
          id: number;
          session_id: string;
          event: string;
          path: string;
          product_id: number | null;
          created_at: string;
        };
        Insert: {
          session_id: string;
          event: string;
          path?: string;
          product_id?: number | null;
          created_at?: string;
        };
        Update: {
          session_id?: string;
          event?: string;
          path?: string;
          product_id?: number | null;
          created_at?: string;
        };
        Relationships: [];
      };
      bi_settings: {
        Row: {
          id: number;
          health_green_min: number;
          health_yellow_min: number;
          points_green: number;
          points_yellow: number;
          points_red: number;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          id?: number;
          health_green_min?: number;
          health_yellow_min?: number;
          points_green?: number;
          points_yellow?: number;
          points_red?: number;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          id?: number;
          health_green_min?: number;
          health_yellow_min?: number;
          points_green?: number;
          points_yellow?: number;
          points_red?: number;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      kpi_change_log: {
        Row: {
          id: number;
          entity: string;
          entity_key: string;
          field: string;
          old_value: string | null;
          new_value: string | null;
          changed_by: string | null;
          changed_by_email: string;
          changed_at: string;
        };
        Insert: {
          entity: string;
          entity_key: string;
          field: string;
          old_value?: string | null;
          new_value?: string | null;
          changed_by?: string | null;
          changed_by_email?: string;
          changed_at?: string;
        };
        Update: {
          entity?: string;
          entity_key?: string;
          field?: string;
          old_value?: string | null;
          new_value?: string | null;
          changed_by?: string | null;
          changed_by_email?: string;
          changed_at?: string;
        };
        Relationships: [];
      };
      kpi_dashboards: {
        Row: {
          key: string;
          name: string;
          description: string;
          weight: number;
          position: number;
          active: boolean;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          key: string;
          name: string;
          description?: string;
          weight?: number;
          position?: number;
          active?: boolean;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          key?: string;
          name?: string;
          description?: string;
          weight?: number;
          position?: number;
          active?: boolean;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      kpi_definitions: {
        Row: {
          key: string;
          dashboard_key: string;
          name: string;
          description: string;
          unit: string;
          kpi_type: string;
          target: number | null;
          green_limit: number | null;
          yellow_limit: number | null;
          red_limit: number | null;
          range_min: number | null;
          range_max: number | null;
          weight: number;
          criticality: string;
          frequency: string;
          scales_with_period: boolean;
          param_value: number | null;
          param_label: string;
          position: number;
          active: boolean;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          key: string;
          dashboard_key: string;
          name: string;
          description?: string;
          unit: string;
          kpi_type: string;
          target?: number | null;
          green_limit?: number | null;
          yellow_limit?: number | null;
          red_limit?: number | null;
          range_min?: number | null;
          range_max?: number | null;
          weight?: number;
          criticality?: string;
          frequency?: string;
          scales_with_period?: boolean;
          param_value?: number | null;
          param_label?: string;
          position?: number;
          active?: boolean;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          key?: string;
          dashboard_key?: string;
          name?: string;
          description?: string;
          unit?: string;
          kpi_type?: string;
          target?: number | null;
          green_limit?: number | null;
          yellow_limit?: number | null;
          red_limit?: number | null;
          range_min?: number | null;
          range_max?: number | null;
          weight?: number;
          criticality?: string;
          frequency?: string;
          scales_with_period?: boolean;
          param_value?: number | null;
          param_label?: string;
          position?: number;
          active?: boolean;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      support_tickets: {
        Row: {
          id: string;
          number: string;
          customer_name: string;
          customer_email: string;
          order_id: string | null;
          channel: string;
          subject: string;
          status: string;
          opened_at: string;
          first_response_at: string | null;
          resolved_at: string | null;
          rating: number | null;
          notes: string;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          number?: string;
          customer_name?: string;
          customer_email?: string;
          order_id?: string | null;
          channel?: string;
          subject: string;
          status?: string;
          opened_at?: string;
          first_response_at?: string | null;
          resolved_at?: string | null;
          rating?: number | null;
          notes?: string;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          number?: string;
          customer_name?: string;
          customer_email?: string;
          order_id?: string | null;
          channel?: string;
          subject?: string;
          status?: string;
          opened_at?: string;
          first_response_at?: string | null;
          resolved_at?: string | null;
          rating?: number | null;
          notes?: string;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      store_settings: {
        Row: {
          free_shipping_min: number | null;
          id: number;
          max_installments: number;
          pickup_enabled: boolean;
          pickup_instructions: string;
          production_days: number;
          reservation_minutes: number;
          shipping_flat_rate: number;
          updated_at: string;
        };
        Insert: {
          free_shipping_min?: number | null;
          id?: number;
          max_installments?: number;
          pickup_enabled?: boolean;
          pickup_instructions?: string;
          production_days?: number;
          reservation_minutes?: number;
          shipping_flat_rate?: number;
          updated_at?: string;
        };
        Update: {
          free_shipping_min?: number | null;
          id?: number;
          max_installments?: number;
          pickup_enabled?: boolean;
          pickup_instructions?: string;
          production_days?: number;
          reservation_minutes?: number;
          shipping_flat_rate?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      user_roles: {
        Row: {
          id: string;
          role: Database["public"]["Enums"]["app_role"];
          user_id: string;
        };
        Insert: {
          id?: string;
          role: Database["public"]["Enums"]["app_role"];
          user_id: string;
        };
        Update: {
          id?: string;
          role?: Database["public"]["Enums"]["app_role"];
          user_id?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      admin_adjust_stock: {
        Args: {
          _product_id: number;
          _quantity: number;
          _reason: string;
          _type: Database["public"]["Enums"]["stock_movement_type"];
        };
        Returns: number;
      };
      admin_dashboard: {
        Args: {
          _days?: number;
        };
        Returns: Json;
      };
      admin_delete_category: {
        Args: {
          _id: number;
          _move_to?: number;
        };
        Returns: Json;
      };
      admin_reorder_categories: {
        Args: {
          _ids: number[];
        };
        Returns: undefined;
      };
      admin_sales_report: {
        Args: {
          _from: string;
          _to: string;
        };
        Returns: Json;
      };
      admin_update_order_status: {
        Args: {
          _message?: string;
          _order_id: string;
          _status: Database["public"]["Enums"]["order_status"];
          _tracking_code?: string;
        };
        Returns: Json;
      };
      apply_payment_reversal: {
        Args: {
          _kind: string;
          _order_id: string;
          _reason: string;
          _refunded_total: number;
        };
        Returns: Json;
      };
      evaluate_coupon: {
        Args: {
          _code: string;
          _email: string;
          _subtotal: number;
        };
        Returns: Json;
      };
      expire_pending_orders: {
        Args: never;
        Returns: number;
      };
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"];
          _user_id: string;
        };
        Returns: boolean;
      };
      mark_order_paid: {
        Args: {
          _method: Database["public"]["Enums"]["payment_method"];
          _order_id: string;
        };
        Returns: Json;
      };
      place_order: {
        Args: {
          _payload: Json;
        };
        Returns: Json;
      };
      quote_order: {
        Args: {
          _payload: Json;
        };
        Returns: Json;
      };
      release_order: {
        Args: {
          _order_id: string;
          _reason: string;
          _status: Database["public"]["Enums"]["order_status"];
        };
        Returns: boolean;
      };
      restock_order: {
        Args: {
          _order_id: string;
          _reason: string;
          _type: Database["public"]["Enums"]["stock_movement_type"];
        };
        Returns: undefined;
      };
      slugify: {
        Args: {
          value: string;
        };
        Returns: string;
      };
      unique_category_slug: {
        Args: {
          _ignore_id?: number;
          _name: string;
        };
        Returns: string;
      };
    };
    Enums: {
      app_role: "admin" | "user";
      coupon_type: "percent" | "fixed" | "free_shipping";
      order_status:
        | "pending_payment"
        | "paid"
        | "in_production"
        | "ready_to_ship"
        | "shipped"
        | "delivered"
        | "cancelled"
        | "expired"
        | "refunded";
      payment_method: "pix" | "credit_card" | "debit_card";
      payment_status:
        | "pending"
        | "in_process"
        | "approved"
        | "rejected"
        | "cancelled"
        | "refunded"
        | "expired"
        | "charged_back";
      shipping_method: "delivery" | "pickup";
      stock_movement_type: "entrada" | "saida" | "ajuste" | "reserva" | "liberacao" | "devolucao";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema["CompositeTypes"] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "user"],
      coupon_type: ["percent", "fixed", "free_shipping"],
      order_status: [
        "pending_payment",
        "paid",
        "in_production",
        "ready_to_ship",
        "shipped",
        "delivered",
        "cancelled",
        "expired",
        "refunded",
      ],
      payment_method: ["pix", "credit_card", "debit_card"],
      payment_status: [
        "pending",
        "in_process",
        "approved",
        "rejected",
        "cancelled",
        "refunded",
        "expired",
        "charged_back",
      ],
      shipping_method: ["delivery", "pickup"],
      stock_movement_type: ["entrada", "saida", "ajuste", "reserva", "liberacao", "devolucao"],
    },
  },
} as const;
