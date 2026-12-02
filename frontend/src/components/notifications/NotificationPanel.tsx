'use client';

import { useNotifications } from '@/lib/notifications/context';
import { Button } from '@/components/ui/Button';
import { ReviewIcon } from '@/components/ui/ReviewIcon';
import styles from './NotificationPanel.module.css';
import { useRouter } from 'next/navigation';

export function NotificationPanel() {
  const router = useRouter();
  const { notifications, unreadCount, summaryUnavailable, readAllPending, readError, isOpen, closePanel, markRead, markAllRead } = useNotifications();

  if (!isOpen) return null;

  let summary = 'Đang tải số thông báo chưa đọc…';
  if (summaryUnavailable) summary = 'Chưa đồng bộ được số thông báo chưa đọc.';
  else if (unreadCount === 0) summary = 'Bạn đã đọc tất cả thông báo';
  else if (unreadCount !== null) summary = `${unreadCount} thông báo chưa đọc`;

  return (
    <div className={styles.overlay} onClick={closePanel}>
      <aside id="notification-panel" className={styles.panel} aria-label="Thông báo" onClick={(event) => event.stopPropagation()}>
        <div className={styles.header}>
          <div>
            <h3>Thông báo</h3>
            <p className={styles.summary} role="status">{summary}</p>
          </div>
          <button type="button" className={styles.closeButton} onClick={closePanel} aria-label="Đóng thông báo">
            Đóng
          </button>
        </div>

        <div className={styles.actions}>
          <Button variant="ghost" size="sm" onClick={markAllRead} loading={readAllPending} disabled={unreadCount === 0}>Đánh dấu tất cả đã đọc</Button>
          {readError && <p className={styles.summary} role="alert">{readError}</p>}
        </div>

        <div className={styles.list}>
          {notifications.length === 0 ? (
            <div className={styles.empty}>Chưa có thông báo.</div>
          ) : (
            notifications.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`${styles.item} ${item.read ? styles.read : styles.unread} ${item.type === 'content.reported' ? styles.report : ''}`}
                onClick={() => {
                  if (!item.read) markRead(item.id);
                  if (item.href) {
                    closePanel();
                    router.push(item.href);
                  }
                }}
              >
                {item.type === 'content.reported' && <span className={styles.flag}><ReviewIcon kind="flag" /></span>}
                <div className={styles.content}>
                  <div className={styles.row}>
                    <strong>{item.title}</strong>
                    {!item.read && <span className={styles.new}>Chưa đọc</span>}
                  </div>
                  <p>{item.body}</p>
                  <div className={styles.meta}>
                    <time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</time>
                    {item.href && (
                      <span className={styles.openPost}>
                        {item.type === 'content.reported' ? 'Mở hồ sơ' : 'Xem chi tiết'} <span aria-hidden="true">→</span>
                      </span>
                    )}
                  </div>
                </div>
              </button>
            ))
          )}
        </div>

      </aside>
    </div>
  );
}
