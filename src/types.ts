export type NotificationType = 'approval' | 'question' | 'finished' | 'info' | 'error';
export type NotificationStatus = 'open' | 'unread' | 'read' | 'approved' | 'denied' | 'answered';
export type Risk = 'low' | 'medium' | 'high';
export type Tab = 'needs' | 'updates' | 'resolved';
export type Page = 'inbox' | 'connect';

export interface AgentNotification {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  details: string;
  risk: Risk | null;
  source: string;
  status: NotificationStatus;
  reply: string | null;
  createdAt: number;
  updatedAt: number;
  decidedAt: number | null;
}

export interface AuthState {
  configured: boolean;
  authenticated: boolean;
  setupKeyRequired?: boolean;
  user?: { name: string };
  apiKey?: string;
}

export interface Counts {
  needsYou: number;
  unreadUpdates: number;
  total: number;
}

export type PushState = 'checking' | 'unsupported' | 'off' | 'on' | 'denied' | 'working' | 'error';

export type ToastTone = 'success' | 'error' | 'info';

export interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
}

export type DecisionAction = 'approve' | 'deny' | 'answer' | 'read' | 'unread';

export interface BusyState {
  id: string;
  action: string;
}
