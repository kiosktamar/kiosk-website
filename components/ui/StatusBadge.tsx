import type { OrderStatus } from '@/lib/contracts/api';
import { ORDER_STATUS_LABEL } from '@/lib/contracts/labels';
import { Badge, type BadgeTone } from './Badge';

export interface StatusBadgeProps {
  status: OrderStatus;
  audience: 'student' | 'admin';
  'data-testid'?: string;
}

const STATUS_TONE: Record<OrderStatus, BadgeTone> = {
  PENDING: 'warning',
  READY: 'success',
  PAID: 'neutral',
  CANCELED: 'danger',
};

export function StatusBadge({ status, audience, 'data-testid': testId }: StatusBadgeProps) {
  return (
    <Badge tone={STATUS_TONE[status]} data-testid={testId}>
      {ORDER_STATUS_LABEL[audience][status]}
    </Badge>
  );
}
