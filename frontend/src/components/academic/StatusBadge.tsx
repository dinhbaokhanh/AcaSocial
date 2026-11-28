import type { PostStatus } from '@/types'
import { Badge } from '@/components/ui/Badge'

interface StatusBadgeProps {
  status: PostStatus
  size?: 'sm' | 'md'
}

const STATUS_CONFIG: Record<
  PostStatus,
  { label: string; variant: 'verified' | 'warning' | 'muted' }
> = {
  closed: { label: 'Đã đóng', variant: 'warning' },
  open: { label: 'Đang mở', variant: 'muted' },
}

export function StatusBadge({ status, size = 'sm' }: StatusBadgeProps) {
  if (status === 'open') return null

  const config = STATUS_CONFIG[status]
  if (!config) return null

  return (
    <Badge variant={config.variant} size={size}>
      {config.label}
    </Badge>
  )
}
