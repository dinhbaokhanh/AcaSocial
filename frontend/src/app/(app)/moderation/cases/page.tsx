"use client";

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { ReviewIcon } from '@/components/ui/ReviewIcon';
import { Select } from '@/components/ui/Select';
import { apiGet, apiPost, getSessionVersion } from '@/lib/api/client';
import {
  getModerationLabel, moderationApi, moderationReviewSignalLabels, REPORT_REASONS,
  type PendingContent, type Step7AnalysisResult,
} from '@/lib/api/moderation';
import { useAuth } from '@/lib/auth/context';
import { useConfirm } from '@/lib/confirm/context';
import styles from './cases.module.css';

const caseStatuses = { open: 'Chưa nhận', claimed: 'Đã nhận', resolved: 'Đã xử lý' };
const caseStatusKeys = ['open', 'claimed', 'resolved'] as const;
const statusIcons = { open: 'flag', claimed: 'clock', resolved: 'check' } as const;
/** Khớp MODERATION_PAGE_SIZE mặc định của discussion-service. */
const PAGE_SIZE = 30;
const listDate = new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
const reasonOptions = [{ value: '', label: 'Tất cả lý do' }, ...REPORT_REASONS];
const reasonLabels = new Map(REPORT_REASONS.map(({ value, label }) => [value, label]));
const aiStates: Record<string, string> = {
  pending: 'Chờ phân tích',
  processing: 'Đang phân tích',
  succeeded: 'Đã có kết quả',
  failed: 'Chưa lấy được kết quả',
  stale: 'Kết quả đã cũ',
};
const step7Routes = {
  low_risk: 'Hợp lệ',
  review: 'Cần xem xét',
  review_high: 'Rủi ro cao, cần xem xét',
};
const actionLabels: Record<string, string> = {
  allow: 'Cho hiển thị',
  hide: 'Ẩn bài viết',
  delete: 'Đã xóa bài viết',
  hold: 'Tạm giữ',
  review: 'Cần xem xét',
};

interface Case {
  id: string;
  entityId: string;
  discussionId: string;
  contentVersion: number;
  reportCount: number;
  status: keyof typeof caseStatuses;
  assignedTo: string | null;
  createdAt: string;
  post: {
    title: string;
    content: string;
    moderationStatus: PendingContent['moderationStatus'];
    pendingRevision: boolean;
    currentVersion: number;
    deleted: boolean;
    draft: { title: string; content: string } | null;
  };
  ai: {
    state: string;
    /** Hành động AI đề xuất (AIModerationJob.result). */
    result: string | null;
    errorCode: string | null;
    analyzedTitle: string;
    analyzedContent: string;
    step7: Step7AnalysisResult | null;
    categories: { code: string; explanation: string; evidence: string }[];
  } | null;
  reports: { reason: string; details: string; createdAt: string }[];
  resolution: { decision: string; note: string } | null;
}

export default function CasesPage() {
  return (
    <Suspense fallback={<p role="status">Đang tải hồ sơ…</p>}>
      <CasesRoute />
    </Suspense>
  );
}

type CaseStatus = keyof typeof caseStatuses;
type CaseFilters = { status: CaseStatus; reason: string; page: number };

function readCaseFilters(params: Pick<URLSearchParams, 'get'>): CaseFilters {
  const status = params.get('status');
  const reason = params.get('reason');
  const page = Number(params.get('page'));
  return {
    status: status && status in caseStatuses ? status as CaseStatus : 'open',
    reason: reason && reasonLabels.has(reason) ? reason : '',
    page: Number.isSafeInteger(page) && page > 0 ? page : 1,
  };
}

/** Bộ lọc nằm trên URL để mở chi tiết rồi quay lại vẫn giữ đúng danh sách. */
function casesHref({ status, reason, page }: CaseFilters, caseId?: string) {
  const params = new URLSearchParams();
  if (caseId) params.set('case', caseId);
  if (status !== 'open') params.set('status', status);
  if (reason) params.set('reason', reason);
  if (page > 1) params.set('page', String(page));
  const query = params.toString();
  return query ? `/moderation/cases?${query}` : '/moderation/cases';
}

function CasesRoute() {
  const params = useSearchParams();
  const caseId = params.get('case');
  return <Cases key={caseId ?? 'list'} caseId={caseId} filters={readCaseFilters(params)} />;
}

function Cases({ caseId, filters }: { caseId: string | null; filters: CaseFilters }) {
  const { user, isLoading } = useAuth();
  const confirm = useConfirm();
  const router = useRouter();
  const canReview = user?.role === 'admin' || user?.role === 'moderator';
  const { status, page, reason } = filters;
  const [reload, setReload] = useState(0);
  const [result, setResult] = useState<{ key: string; data?: Case[]; error?: string }>();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const query = new URLSearchParams(caseId !== null
    ? { caseId }
    : { status, page: String(page), ...(reason ? { reason } : {}) }).toString();
  const requestKey = JSON.stringify([query, reload, user?.id]);
  const current = result?.key === requestKey ? result : undefined;
  const items = current?.data ?? [];
  const loading = isLoading || (canReview && !current);

  useEffect(() => {
    if (isLoading || !canReview) return;
    const controller = new AbortController();
    const { signal } = controller;
    void apiGet<Case[]>(`/api/moderation/cases?${query}`, true, signal).then((data) => {
      if (!signal.aborted) setResult({ key: requestKey, data });
    }).catch((error: unknown) => {
      if (!signal.aborted) {
        setResult({ key: requestKey, error: error instanceof Error ? error.message : 'Không tải được hồ sơ.' });
      }
    });
    return () => controller.abort();
  }, [canReview, isLoading, query, requestKey]);

  function reloadCases() {
    setMessage('');
    setReload((value) => value + 1);
  }

  function changeFilters(changes: Partial<CaseFilters>) {
    setMessage('');
    router.replace(casesHref({ ...filters, page: 1, ...changes }), { scroll: false });
  }

  async function act(action: () => Promise<unknown>) {
    setBusy(true);
    setMessage('');
    try {
      await action();
      reloadCases();
      return true;
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Không thể thực hiện thao tác.');
      return false;
    } finally {
      setBusy(false);
    }
  }

  const claim = (item: Case) => act(() => apiPost(`/api/moderation/cases/${item.id}/claim`, {}, true));

  async function claimAndOpen(item: Case) {
    if (await claim(item)) router.push(casesHref(filters, item.id));
  }

  async function review(item: Case, decision: 'allow' | 'hide') {
    const title = decision === 'hide' ? 'Ẩn bài viết' : 'Cho hiển thị bài viết';
    const session = getSessionVersion();
    const note = await confirm.prompt({
      title, label: 'Lý do kiểm duyệt', confirmLabel: title, danger: decision === 'hide', maxLength: 2000,
    });
    if (note === null || getSessionVersion() !== session) return;
    await act(() => moderationApi.review({
      id: item.discussionId,
      entityType: 'discussion',
      contentVersion: item.post.currentVersion,
      moderationStatus: item.post.moderationStatus,
      content: item.post.draft?.content ?? item.post.content,
    }, decision, note));
  }

  const withAction = status === 'open';

  return (
    <section className={styles.page}>
      <header className={styles.header}>
        <div>
          {canReview && (
            <Link className={styles.back} href={caseId === null ? '/moderation' : casesHref(filters)}>
              <span aria-hidden="true">←</span> {caseId === null ? 'Duyệt bài viết' : 'Tất cả hồ sơ'}
            </Link>
          )}
          <h1>Hồ sơ báo cáo</h1>
          {caseId === null && (
            <p className={styles.muted}>Bài viết bị người dùng báo cáo hoặc được AI đánh dấu cần xem xét.</p>
          )}
        </div>
        {canReview && (
          <Button variant="outline" size="sm" iconLeft={<ReviewIcon kind="refresh" />} onClick={reloadCases} disabled={loading || busy}>
            Tải lại
          </Button>
        )}
      </header>
      {!loading && !canReview && <p className={styles.feedback} role="alert">Tài khoản của bạn không có quyền xem hồ sơ kiểm duyệt.</p>}
      {canReview && caseId !== null && (
        <>
          {message && <p className={styles.feedback} role="alert">{message}</p>}
          {current?.error && <p className={styles.feedback} role="alert">{current.error}</p>}
          {loading && <p className={styles.feedback} role="status">Đang tải hồ sơ…</p>}
          {!loading && !current?.error && items.length === 0 && (
            <p className={styles.feedback}>Hồ sơ không còn khả dụng.</p>
          )}
          {items.map((item) => (
            <CaseCard
              key={item.id}
              item={item}
              busy={busy}
              onClaim={() => void claim(item)}
              onReview={(decision) => void review(item, decision)}
            />
          ))}
        </>
      )}
      {canReview && caseId === null && (
        <>
          <div className={styles.tabs} role="group" aria-label="Trạng thái hồ sơ">
            {caseStatusKeys.map((key) => (
              <button
                key={key}
                type="button"
                className={styles.tab}
                data-status={key}
                aria-pressed={status === key}
                disabled={busy}
                onClick={() => changeFilters({ status: key })}
              >
                <span className={styles.tabIcon}><ReviewIcon kind={statusIcons[key]} /></span>
                {caseStatuses[key]}
              </button>
            ))}
          </div>
          <div className={styles.filters}>
            <Select id="case-reason" label="Lý do báo cáo" options={reasonOptions} value={reason} disabled={busy}
              onChange={(event) => changeFilters({ reason: event.target.value })} />
          </div>
          {message && <p className={styles.feedback} role="alert">{message}</p>}
          <section className={styles.list} aria-label="Danh sách hồ sơ báo cáo" aria-busy={loading}>
            <div className={`${styles.listHead} ${withAction ? styles.withAction : ''}`}>
              <span>Trạng thái</span>
              <span><strong>{caseStatuses[status]}</strong> · Trang {page}</span>
              <span className={styles.countHeading}>Báo cáo</span>
              <span className={styles.dateHeading}>Ngày mở</span>
              {withAction && <span aria-hidden="true" />}
            </div>
            {loading ? (
              <div className={styles.empty} role="status">
                <ReviewIcon kind="clock" />
                <p>Đang tải hồ sơ…</p>
              </div>
            ) : current?.error ? (
              <div className={styles.empty} role="alert">
                <h2>Không tải được danh sách</h2>
                <p className={styles.muted}>{current.error}</p>
                <Button variant="outline" size="sm" onClick={reloadCases}>Thử lại</Button>
              </div>
            ) : items.length === 0 ? (
              <div className={styles.empty}>
                <ReviewIcon kind="check" />
                <h2>Không có hồ sơ</h2>
                {reason ? (
                  <>
                    <p className={styles.muted}>Không có hồ sơ phù hợp với bộ lọc hiện tại.</p>
                    <Button variant="outline" size="sm" onClick={() => changeFilters({ reason: '' })}>Xóa bộ lọc</Button>
                  </>
                ) : (
                  <p className={styles.muted}>Chưa có hồ sơ ở trạng thái này.</p>
                )}
              </div>
            ) : (
              <ul className={styles.rows} role="list">
                {items.map((item) => (
                  <CaseRow
                    key={item.id}
                    item={item}
                    href={casesHref(filters, item.id)}
                    userId={user?.id}
                    busy={busy}
                    onClaim={() => void claimAndOpen(item)}
                  />
                ))}
              </ul>
            )}
            {(page > 1 || items.length === PAGE_SIZE) && (
              <nav className={styles.pagination} aria-label="Phân trang hồ sơ">
                <Button size="sm" variant="ghost" disabled={page === 1 || busy || loading} onClick={() => changeFilters({ page: page - 1 })}>← Trước</Button>
                <span>Trang {page}</span>
                <Button size="sm" variant="ghost" disabled={items.length < PAGE_SIZE || busy || loading} onClick={() => changeFilters({ page: page + 1 })}>Sau →</Button>
              </nav>
            )}
          </section>
        </>
      )}
    </section>
  );
}

/** Lý do được báo cáo nhiều nhất, kèm số lý do khác. */
function summarizeReasons(reports: Case['reports']) {
  if (!reports.length) return 'Do AI mở hồ sơ';
  const counts = new Map<string, number>();
  for (const { reason } of reports) counts.set(reason, (counts.get(reason) ?? 0) + 1);
  const [[top, count], ...rest] = [...counts].sort((a, b) => b[1] - a[1]);
  const label = reasonLabels.get(top) ?? top;
  return `${label}${count > 1 ? ` ×${count}` : ''}${rest.length ? ` · +${rest.length} lý do khác` : ''}`;
}

function CaseRow({ item, href, userId, busy, onClaim }: {
  item: Case;
  href: string;
  userId?: string;
  busy: boolean;
  onClaim: () => void;
}) {
  const step7 = item.ai?.state === 'succeeded' ? item.ai.step7 : null;
  const statusLabel = item.status === 'claimed'
    ? item.assignedTo === userId ? 'Bạn đang xử lý' : 'Người khác xử lý'
    : caseStatuses[item.status];
  const canClaim = item.status === 'open';

  return (
    <li className={`${styles.entry} ${canClaim ? styles.withAction : ''}`}>
      <Link href={href} className={styles.row}>
        <span className={`${styles.status} ${styles[item.status]}`}>{statusLabel}</span>
        <span className={styles.post}>
          <strong>{item.post.title}</strong>
          <span className={styles.meta}>
            {summarizeReasons(item.reports)}
            {step7 && ` · AI: ${step7Routes[step7.route]}`}
            {item.post.deleted && ' · Bài viết đã xóa'}
          </span>
        </span>
        <span className={styles.count} aria-label={`${item.reportCount} báo cáo`}>
          <ReviewIcon kind="flag" /> {item.reportCount}
        </span>
        <time className={styles.date} dateTime={item.createdAt}>{listDate.format(new Date(item.createdAt))}</time>
      </Link>
      {canClaim && (
        <div className={styles.rowAction}>
          <Button size="sm" variant="outline" disabled={busy} onClick={onClaim}>Nhận</Button>
        </div>
      )}
    </li>
  );
}

function CaseCard({ item, busy, onClaim, onReview }: {
  item: Case;
  busy: boolean;
  onClaim: () => void;
  onReview: (decision: 'allow' | 'hide') => void;
}) {
  const isCurrent = item.post.currentVersion === item.contentVersion;
  const canClaim = item.status === 'open';
  const canDecide = item.status !== 'resolved' && isCurrent;
  const step7 = item.ai?.step7;
  const label = step7 && getModerationLabel(step7);

  return (
    <article className={styles.card}>
      <div className={styles.cardHeader}>
        <div>
          <h2>{item.post.deleted ? item.post.title : <Link href={`/posts/${item.discussionId}`}>{item.post.title}</Link>}</h2>
          <p className={styles.version}>
            Phiên bản hồ sơ {item.contentVersion}{!isCurrent && ` · Phiên bản hiện tại ${item.post.currentVersion}`}
            {item.post.deleted && ' · Bài viết đã xóa'}
          </p>
        </div>
        <span className={`${styles.status} ${styles[item.status]}`}>{caseStatuses[item.status]}</span>
      </div>

      <section className={styles.cardSection} aria-label="Báo cáo vi phạm">
        <h3 className={styles.sectionTitle}><ReviewIcon kind="flag" /> Báo cáo vi phạm <span>{item.reportCount}</span></h3>
        {item.reports.length ? (
          <ul className={styles.reports}>
            {item.reports.map((report, index) => (
              <li key={index}>
                <strong>{reasonLabels.get(report.reason) ?? report.reason}</strong>
                {report.details && <p>{report.details}</p>}
              </li>
            ))}
          </ul>
        ) : <p className={styles.muted}>Chưa có báo cáo từ người dùng.</p>}
      </section>

      {item.status === 'resolved' && item.resolution && (
        <section className={styles.cardSection}>
          <h3 className={styles.sectionTitle}><ReviewIcon kind="check" /> {actionLabels[item.resolution.decision] ?? item.resolution.decision}</h3>
          {item.resolution.note && <p className={styles.preserved}>{item.resolution.note}</p>}
        </section>
      )}

      <details className={styles.analysis}>
        <summary>Phân tích AI <span>{aiStates[item.ai?.state ?? ''] ?? 'Chưa có kết quả'}</span></summary>
        {item.ai?.state === 'failed' && <p>Kiểm duyệt viên có thể xử lý hồ sơ khi AI chưa trả kết quả.</p>}
        {!isCurrent && <p>Phiên bản hiện tại đã thay đổi. Hãy xem bài viết để duyệt phiên bản mới.</p>}
        {isCurrent && item.ai?.state === 'succeeded' && (
          <>
            {step7 ? (
              <p>
                {step7Routes[step7.route]}
                {label && (
                  <>
                    {' · '}
                    {label === 'SPAM' && !step7.label_source ? 'AI nghi ngờ thư rác' : (
                      <>{step7.label_source ? 'Nhãn theo quy tắc ' : 'Nhãn dự đoán '}<strong>{label}</strong></>
                    )}
                  </>
                )}
              </p>
            ) : item.ai.result && <p>Gợi ý {actionLabels[item.ai.result] ?? item.ai.result}</p>}
            {step7?.review_signals?.map((signal) => (
              <p key={signal}>{moderationReviewSignalLabels[signal]}</p>
            ))}
            {item.ai.categories.length > 0 && (
              <ul className={styles.reports}>
                {item.ai.categories.map((category, index) => (
                  <li key={index}><strong>{category.code}</strong><p>{category.explanation}</p><blockquote>{category.evidence}</blockquote></li>
                ))}
              </ul>
            )}
          </>
        )}
        {item.ai && (item.ai.analyzedTitle || item.ai.analyzedContent) && (
          <details className={styles.snapshot}>
            <summary>Nội dung gửi phân tích</summary>
            <p className={styles.preserved}>{item.ai.analyzedTitle}{'\n'}{item.ai.analyzedContent}</p>
          </details>
        )}
      </details>

      {(canClaim || canDecide) && (
        <footer className={styles.actions}>
          {canClaim && <Button variant="outline" size="sm" disabled={busy} onClick={onClaim}>Nhận xử lý</Button>}
          {canDecide && (
            <>
              <Button variant="destructive" size="sm" disabled={busy} onClick={() => onReview('hide')}>Ẩn bài viết</Button>
              <Button size="sm" disabled={busy} onClick={() => onReview('allow')}>Cho hiển thị</Button>
            </>
          )}
        </footer>
      )}
    </article>
  );
}
