/* eslint-disable @typescript-eslint/no-unused-vars, @typescript-eslint/no-explicit-any */


export interface NotificationMetadata {
  messageId: string;
  senderName?: string;
  senderEmail?: string;
  senderPhone?: string;
}

export interface Message {
  id: string;
  subject: string;
  content: string;
  sender_id: string | null;
  recipient_id: string;
  ad_id: string;
  is_read: boolean;
  created_at: string;
  ads?: {
    title: string;
    unique_slug: string;
  } | null;
  sender_profile?: {
    first_name: string | null;
    last_name: string | null;
    email: string;
  } | null;
  guest_info?: {
    name?: string;
    email?: string;
    phone?: string;
  };
}
