'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

import { useAuth } from '@/lib/auth/context';
import { apiGet, apiPatch, getAccessToken } from '@/lib/api/client';
import { API_BASE_URL } from '@/lib/constants';
import { consumeNotificationStream } from './stream';

export type NotificationType =
  | 'answer.created'
  | 'answer.accepted'
  | 'mention.created'
  | 'badge.awarded'
  | 'user.followed'
  | 'system.security_warning'
  | 'content.reported'
  | 'discussion.created'
  | 'comment.created';

export interface AppNotification {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  createdAt: string;
  read: boolean;
  actorName?: string;
  href?: string;
}

interface NotificationContextValue {
  notifications: AppNotification[];
  unreadCount: number | null;
  summaryUnavailable: boolean;
  readAllPending: boolean;
  readError: string;
  isOpen: boolean;
  togglePanel: () => void;
  openPanel: () => void;
  closePanel: () => void;
  pushNotification: (input: Omit<AppNotification, 'id' | 'createdAt' | 'read'>) => void;
  markRead: (id: string) => void;
  markAllRead: () => void;
  triggerDemo: (type?: NotificationType) => void;
}

const NotificationContext = createContext<NotificationContextValue | null>(null);

const demoTemplates: Record<NotificationType, Omit<AppNotification, 'id' | 'createdAt' | 'read'>> = {
  'answer.created': {
    type: 'answer.created',
    title: 'New answer received',
    body: 'Huy just answered your question on machine learning.',
    actorName: 'Huy',
  },
  'answer.accepted': {
    type: 'answer.accepted',
    title: 'Your answer was accepted',
    body: 'Your answer on reinforcement learning has been marked as the accepted solution.',
    actorName: 'Lan',
  },
  'mention.created': {
    type: 'mention.created',
    title: 'You were mentioned',
    body: 'Nam mentioned you in a discussion about distributed systems.',
    actorName: 'Nam',
  },
  'badge.awarded': {
    type: 'badge.awarded',
    title: 'New badge unlocked',
    body: 'You earned the Contributor badge for helping the community.',
    actorName: 'AcaSocial',
  },
  'user.followed': {
    type: 'user.followed',
    title: 'New follower',
    body: 'Your profile was followed by an academic peer.',
    actorName: 'An',
  },
  'system.security_warning': {
    type: 'system.security_warning',
    title: 'Security alert',
    body: 'A new sign-in was detected from a different device. Review it now.',
    actorName: 'System',
  },
  'discussion.created': {
    type: 'discussion.created',
    title: 'Bài viết mới được tạo',
    body: 'Bạn vừa tạo một bài viết mới thành công.',
  },
  'content.reported': {
    type: 'content.reported',
    title: 'Bài viết có báo cáo vi phạm',
    body: 'Mở hồ sơ kiểm duyệt để xem lý do và xử lý báo cáo.',
  },
  'comment.created': {
    type: 'comment.created',
    title: 'Có bình luận mới trên bài viết của bạn',
    body: 'Có người vừa bình luận vào bài viết của bạn.',
  },
};

// Shape returned by the notification-service REST API
interface ApiNotification {
  id: string;
  type: string;
  title: string;
  body: string;
  createdAt: string;
  readAt: string | null;
  actorId?: string | null;
  data?: Record<string, unknown>;
}

function mapApiNotification(n: ApiNotification): AppNotification {
  const { caseId, discussionId, roomId } = n.data ?? {};
  let href: string | undefined;
  if (n.type === 'content.reported') {
    if (typeof caseId === 'string') href = `/moderation/cases?${new URLSearchParams({ case: caseId })}`;
  } else if (typeof discussionId === 'string') {
    href = `/posts/${encodeURIComponent(discussionId)}`;
  } else if (typeof roomId === 'string') {
    href = `/rooms/${encodeURIComponent(roomId)}`;
  }
  return {
    id: n.id,
    type: (n.type as NotificationType) ?? 'system.security_warning',
    title: n.title,
    body: n.body,
    createdAt: n.createdAt,
    read: n.readAt !== null,
    actorName: typeof n.data?.actorName === 'string' ? n.data.actorName : undefined,
<<<<<<< HEAD
    href: n.type === 'reputation.changed' || n.type === 'badge.awarded' || n.type === 'badge.revoked' ? '/reputation' : typeof n.data?.discussionId === 'string'
      ? `/posts/${encodeURIComponent(n.data.discussionId)}`
      : typeof n.data?.roomId === 'string' ? `/rooms/${encodeURIComponent(n.data.roomId)}` : undefined,
=======
    href,
>>>>>>> 23fb634c (Cap nhat giao dien, kiem duyet va thong bao)
  };
}

export function NotificationProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  return <SessionNotificationProvider key={user?.id ?? 'guest'} userId={user?.id}>{children}</SessionNotificationProvider>;
}

function SessionNotificationProvider({ children, userId }: { children: ReactNode; userId?: string }) {
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState<number | null>(null);
  const [summaryUnavailable, setSummaryUnavailable] = useState(false);
  const [readAllPending, setReadAllPending] = useState(false);
  const [readError, setReadError] = useState('');
  const summaryRequest = useRef(0);

  const merge = useCallback((entries: ApiNotification[]) => {
    setNotifications((current) => {
      const byId = new Map(current.map((item) => [item.id, item]));
      for (const entry of entries) {
        const mapped = mapApiNotification(entry);
        byId.set(entry.id, { ...mapped, read: mapped.read || byId.get(entry.id)?.read || false });
      }
      return [...byId.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 30);
    });
  }, []);

  const loadRecent = useCallback(async (signal?: AbortSignal) => {
    const entries = await apiGet<ApiNotification[]>('/api/notifications?limit=30', true, signal);
    if (!signal?.aborted) merge(entries);
  }, [merge]);

  const loadSummary = useCallback(async (signal?: AbortSignal) => {
    const request = ++summaryRequest.current;
    try {
      const result = await apiGet<{ unreadCount: number }>('/api/notifications/unread-summary', true, signal);
      if (!signal?.aborted && request === summaryRequest.current) {
        setUnreadCount(result.unreadCount);
        setSummaryUnavailable(false);
      }
    } catch {
      if (!signal?.aborted && request === summaryRequest.current) setSummaryUnavailable(true);
    }
  }, []);

  const pushNotification = useCallback((input: Omit<AppNotification, 'id' | 'createdAt' | 'read'>) => {
    const entry: AppNotification = {
      ...input,
      id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
      createdAt: new Date().toISOString(),
      read: false,
    };

    setNotifications((current) => [entry, ...current]);
    setIsOpen(true);
  }, []);

  const markRead = useCallback((id: string) => {
    if (!userId) return;
    setReadError('');
    void apiPatch<ApiNotification>(`/api/notifications/${id}/read`, {}).then((saved) => {
      merge([saved]);
      void loadSummary();
    }).catch(() => setReadError('Không thể đánh dấu thông báo đã đọc.'));
  }, [loadSummary, merge, userId]);

  const markAllRead = useCallback(() => {
    if (!userId || readAllPending) return;
    setReadAllPending(true);
    setReadError('');
    void apiPatch<void>('/api/notifications/read-all', {}).then(async () => {
      const [recent] = await Promise.allSettled([loadRecent(), loadSummary()]);
      if (recent.status === 'rejected') setReadError('Đã đánh dấu tất cả đã đọc. Chưa tải lại được danh sách thông báo.');
    }, () => {
      setReadError('Không thể đánh dấu tất cả đã đọc. Vui lòng thử lại.');
    }).finally(() => setReadAllPending(false));
  }, [loadRecent, loadSummary, readAllPending, userId]);

  const triggerDemo = useCallback((type: NotificationType = 'answer.created') => {
    pushNotification(demoTemplates[type]);
  }, [pushNotification]);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let sync: ReturnType<typeof setTimeout> | undefined;
    let reloadRecent = false;
    if (!userId) return () => controller.abort();

    function scheduleSync(includeRecent: boolean) {
      reloadRecent ||= includeRecent;
      if (sync !== undefined) return;
      sync = setTimeout(() => {
        sync = undefined;
        if (reloadRecent) {
          reloadRecent = false;
          void loadRecent(signal).catch((error) => {
            if (!signal.aborted) console.error('Could not reload notifications', error);
          });
        }
        void loadSummary(signal);
      }, 150);
    }

    const connect = async () => {
      void loadSummary(signal);
      try {
        // Refresh an expired session through the standard API client before connecting.
        await loadRecent(signal);
        if (signal.aborted) return;
        const response = await fetch(
          process.env.NEXT_PUBLIC_NOTIFICATION_STREAM_URL ?? `${API_BASE_URL}/api/notifications/stream`,
          { headers: { Authorization: `Bearer ${getAccessToken()}`, Accept: 'text/event-stream' }, signal },
        );
        if (!response.ok || !response.body) throw new Error(`Notification stream: ${response.status}`);
        // Catch notifications created between the initial request and stream subscription.
        scheduleSync(true);
        await consumeNotificationStream(response.body, (data) => {
          if (signal.aborted) return;
          try {
            const entry = JSON.parse(data) as ApiNotification | { type: 'notifications.read_all' };
            if (entry.type === 'notifications.read_all') {
              scheduleSync(true);
            } else if ('id' in entry && entry.id && entry.createdAt) {
              merge([entry]);
              scheduleSync(false);
            }
          } catch { /* Ignore malformed frames and heartbeat messages. */ }
        });
      } catch (error) {
        if (!signal.aborted) console.error('Notification connection failed', error);
      } finally {
        if (!signal.aborted) retry = setTimeout(() => void connect(), 3000);
      }
    };
    void connect();
    return () => {
      controller.abort();
      clearTimeout(retry);
      clearTimeout(sync);
    };
  }, [loadRecent, loadSummary, merge, userId]);

  const value = useMemo<NotificationContextValue>(
    () => ({
      notifications,
      unreadCount,
      summaryUnavailable,
      readAllPending,
      readError,
      isOpen,
      togglePanel: () => {
        if (!isOpen && userId) void loadSummary();
        setIsOpen(!isOpen);
      },
      openPanel: () => {
        if (userId) void loadSummary();
        setIsOpen(true);
      },
      closePanel: () => setIsOpen(false),
      pushNotification,
      markRead,
      markAllRead,
      triggerDemo,
    }),
    [notifications, unreadCount, summaryUnavailable, readAllPending, readError, isOpen, loadSummary, userId, pushNotification, markRead, markAllRead, triggerDemo],
  );

  return <NotificationContext.Provider value={value}>{children}</NotificationContext.Provider>;
}

export function useNotifications(): NotificationContextValue {
  const context = useContext(NotificationContext);

  if (!context) {
    throw new Error('useNotifications must be used inside NotificationProvider');
  }

  return context;
}

export function createDemoNotification(type: NotificationType): Omit<AppNotification, 'id' | 'createdAt' | 'read'> {
  return demoTemplates[type];
}
