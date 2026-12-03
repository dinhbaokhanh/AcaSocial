"use client";

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { ReviewIcon } from '@/components/ui/ReviewIcon';
import { Select } from '@/components/ui/Select';
import { apiGet, apiPost, getSessionVersion } from '@/lib/api/client';
import { getModerationLabel, moderationApi, REPORT_REASONS, type PendingContent, type Step7AnalysisResult } from '@/lib/api/moderation';
import { useAuth } from '@/lib/auth/context';
import { useConfirm } from '@/lib/confirm/context';
import styles from './cases.module.css';

const caseStatuses = { open: 'Chưa nhận', claimed: 'Đã nhận', resolved: 'Đã xử lý' };
const statusOptions = Object.entries(caseStatuses).map(([value, label]) => ({ value, label }));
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
  low_risk: 'Rủi ro thấp',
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

function CasesRoute() {
  const caseId = useSearchParams().get('case');
  return <Cases key={caseId ?? 'list'} caseId={caseId} />;
}

function Cases({ caseId }: { caseId: string | null }) {
  const { user, isLoading } = useAuth();
  const confirm = useConfirm();
  const canReview = user?.role === 'admin' || user?.role === 'moderator';
  const [status, setStatus] = useState('open');
  const [page, setPage] = useState(1);
  const [reason, setReason] = useState('');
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

  async function act(action: () => Promise<unknown>) {
    setBusy(true);
    setMessage('');
    try {
      await action();
      reloadCases();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Không thể thực hiện thao tác.');
    } finally {
      setBusy(false);
    }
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

  return (
    <section className={styles.page}>
      <header className={styles.header}>
        <div>
          {canReview && (
            <Link className={styles.back} href={caseId === null ? '/moderation' : '/moderation/cases'}>
              <span aria-hidden="true">←</span> {caseId === null ? 'Duyệt bài viết' : 'Tất cả hồ sơ'}
            </Link>
          )}
          <h1>Hồ sơ kiểm duyệt bài viết</h1>
        </div>
        {canReview && (
          <Button variant="outline" size="sm" iconLeft={<ReviewIcon kind="refresh" />} onClick={reloadCases} disabled={loading || busy}>
            Tải lại
          </Button>
        )}
      </header>
      {canReview && caseId === null && (
        <div className={styles.filters}>
          <Select id="case-status" label="Trạng thái" options={statusOptions} value={status} disabled={busy}
            onChange={(event) => { setStatus(event.target.value); setPage(1); setMessage(''); }} />
          <Select id="case-reason" label="Lý do báo cáo" options={reasonOptions} value={reason} disabled={busy}
            onChange={(event) => { setReason(event.target.value); setPage(1); setMessage(''); }} />
        </div>
      )}
      {!loading && !canReview && <p className={styles.feedback} role="alert">Tài khoản của bạn không có quyền xem hồ sơ kiểm duyệt.</p>}
      {message && <p className={styles.feedback} role="alert">{message}</p>}
      {canReview && current?.error && <p className={styles.feedback} role="alert">{current.error}</p>}
      {loading && <p className={styles.feedback} role="status">Đang tải hồ sơ…</p>}
      {canReview && !loading && !current?.error && items.length === 0 && (
        <p className={styles.feedback}>{caseId === null ? 'Không có hồ sơ trong danh sách này.' : 'Hồ sơ không còn khả dụng.'}</p>
      )}
      {canReview && items.map((item) => (
        <CaseCard
          key={item.id}
          item={item}
          busy={busy}
          onClaim={() => void act(() => apiPost(`/api/moderation/cases/${item.id}/claim`, {}, true))}
          onReview={(decision) => void review(item, decision)}
        />
      ))}
      {canReview && caseId === null && (page > 1 || items.length === 30) && (
        <nav className={styles.pagination} aria-label="Phân trang hồ sơ">
          <Button size="sm" variant="outline" disabled={page === 1 || busy || loading} onClick={() => setPage(page - 1)}>Trang trước</Button>
          <span>Trang {page}</span>
          <Button size="sm" variant="outline" disabled={items.length < 30 || busy || loading} onClick={() => setPage(page + 1)}>Trang sau</Button>
        </nav>
      )}
    </section>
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
              <p>{step7Routes[step7.route]}{label && <> · {step7.label_source ? 'Nhãn theo quy tắc ' : 'Nhãn dự đoán '}<strong>{label}</strong></>}
                {' · Điểm rủi ro '}{(step7.violation_score * 100).toFixed(1)}%
              </p>
            ) : item.ai.result && <p>Gợi ý {actionLabels[item.ai.result] ?? item.ai.result}</p>}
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
