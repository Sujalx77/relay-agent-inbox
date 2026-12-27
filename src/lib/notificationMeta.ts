import {
  AlertTriangle,
  CheckCircle2,
  Info,
  MessageCircle,
  ShieldCheck,
  type LucideIcon,
} from 'lucide-react';
import type { NotificationStatus, NotificationType, Risk } from '../types';

interface TypeMeta {
  label: string;
  Icon: LucideIcon;
  tone: string;
  detailsLabel: string;
}

export const TYPE_META: Record<NotificationType, TypeMeta> = {
  approval: {
    label: 'Approval',
    Icon: ShieldCheck,
    tone: 'approval',
    detailsLabel: 'What the agent wants to do',
  },
  question: {
    label: 'Question',
    Icon: MessageCircle,
    tone: 'question',
    detailsLabel: 'Context',
  },
  finished: {
    label: 'Finished',
    Icon: CheckCircle2,
    tone: 'finished',
    detailsLabel: 'Summary',
  },
  info: {
    label: 'Update',
    Icon: Info,
    tone: 'info',
    detailsLabel: 'Details',
  },
  error: {
    label: 'Error',
    Icon: AlertTriangle,
    tone: 'error',
    detailsLabel: 'What went wrong',
  },
};

export const RISK_META: Record<Risk, { label: string; help: string }> = {
  low: {
    label: 'Low impact',
    help: 'This action is easy to undo.',
  },
  medium: {
    label: 'Check the details',
    help: 'Look at what the agent will do before you allow it.',
  },
  high: {
    label: 'High impact',
    help: 'Read this carefully. This action may be hard to undo.',
  },
};

export function isUpdate(type: NotificationType): boolean {
  return type === 'finished' || type === 'info' || type === 'error';
}

export function isOpen(type: NotificationType, status: NotificationStatus): boolean {
  return (type === 'approval' || type === 'question') && status === 'open';
}

export const STATUS_LABEL: Record<NotificationStatus, string> = {
  open: 'Needs you',
  unread: 'Unread',
  read: 'Read',
  approved: 'Approved',
  denied: 'Denied',
  answered: 'Answered',
};
