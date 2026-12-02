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
  entity_id: string;
  content_version: number;
  current_version: number;
  title: string;
  content: string;
  report_count: number;
  status: keyof typeof caseStatuses;
  ai_state: string | null;
  analyzed_title: string | null;
  analyzed_content: string | null;
  moderation_status: PendingContent['moderationStatus'];
  post_deleted?: boolean;
  pending_revision?: { content: string };
  resolution_action: string | null;
  resolution_note: string | null;
  reports: { reason: string; details: string }[] | null;
  ai_result?: {
    recommendedAction: string;
    categories: { code: string; explanation: string; evidence: string }[];
    step7?: Step7AnalysisResult;
  };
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
<<<<<<< HEAD
  return <main><Link href="/moderation">← Kiểm duyệt bài</Link><h1>Hồ sơ báo cáo vi phạm</h1>
    <label>Trạng thái <select value={status} onChange={e => { setStatus(e.target.value); setPage(1); }}>
      <option value="open">Chưa nhận</option><option value="claimed">Đã nhận</option><option value="resolved">Đã xử lý</option>
    </select></label> <button onClick={() => void load()}>Tải lại</button>
    <label> Lý do <select value={reason} onChange={e => { setReason(e.target.value); setPage(1); }}>
      <option value="">Tất cả</option>{['spam','harassment','hate','threat','privacy','other'].map(r => <option key={r}>{r}</option>)}
    </select></label>
    <button disabled={page === 1 || busy} onClick={() => setPage(page - 1)}>Trang trước</button>
    <span> Trang {page} </span><button disabled={items.length < 30 || busy} onClick={() => setPage(page + 1)}>Trang sau</button>
    {message && <p role="alert">{message}</p>}
    {items.length === 0 && <p>Không có hồ sơ trong danh sách này.</p>}
    {items.map(c => <article key={c.id} style={{ border: '1px solid #ccc', padding: 20, marginTop: 16 }}>
      <h2><Link href={`/posts/${c.entity_id}`}>{c.title}</Link></h2>
      <p>{c.report_count} báo cáo · Bản được báo cáo: {c.content_version} · Bản hiện tại: {c.current_version}</p>
      <details><summary>Nội dung được báo cáo</summary><p style={{ whiteSpace: 'pre-wrap' }}>{c.analyzed_title}\n{c.analyzed_content}</p></details>
      <ul>{c.reports?.map((r,i) => <li key={i}>{r.reason}: {r.details}</li>)}</ul>
      <p>Phân tích AI: {c.ai_state ?? 'Chưa có'}</p>
      {c.current_version !== c.content_version ? <p>Nội dung đã thay đổi; không dùng kết quả cũ để duyệt bản mới.</p> : c.ai_state === 'succeeded' && c.ai_result && <div>
        <p>Gợi ý: {c.ai_result.recommendedAction} ({c.ai_result.status}). Người kiểm duyệt quyết định.</p>
        <ul>{c.ai_result.categories.map((x,i) => <li key={i}>{x.code}: {x.explanation}<blockquote>{x.evidence}</blockquote></li>)}</ul>
      </div>}
      {c.status === 'open' && <button disabled={busy} onClick={() => void act(() => apiPost(`/api/moderation/cases/${c.id}/claim`, {}, true))}>Nhận xử lý</button>}
      {c.status !== 'resolved' && c.current_version === c.content_version && <div>
        {(['allow','hide'] as const).map(decision => <button key={decision} disabled={busy} onClick={() => {
          const note = window.prompt('Ghi lý do quyết định kiểm duyệt:');
          if (!note?.trim()) return;
          void act(() => apiPatch(`/api/moderation/discussion/${c.entity_id}`, { decision, expectedVersion: c.current_version,
            expectedModerationStatus: c.moderation_status, expectedContent: c.pending_revision?.content ?? c.content, note }));
        }}>{decision === 'allow' ? 'Duyệt bài' : 'Ẩn / từ chối'}</button>)}
      </div>}
    </article>)}
  </main>;
=======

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
      id: item.entity_id,
      entityType: 'discussion',
      contentVersion: item.current_version,
      moderationStatus: item.moderation_status,
      content: item.moderation_status === 'pending' ? (item.pending_revision?.content ?? item.content) : item.content,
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
  const isCurrent = item.current_version === item.content_version;
  const canClaim = item.status === 'open';
  const canDecide = item.status !== 'resolved' && isCurrent;
  const step7 = item.ai_result?.step7;
  const label = step7 && getModerationLabel(step7);

  return (
    <article className={styles.card}>
      <div className={styles.cardHeader}>
        <div>
          <h2>{item.post_deleted ? item.title : <Link href={`/posts/${item.entity_id}`}>{item.title}</Link>}</h2>
          <p className={styles.version}>
            Phiên bản hồ sơ {item.content_version}{!isCurrent && ` · Phiên bản hiện tại ${item.current_version}`}
            {item.post_deleted && ' · Bài viết đã xóa'}
          </p>
        </div>
        <span className={`${styles.status} ${styles[item.status]}`}>{caseStatuses[item.status]}</span>
      </div>

      <section className={styles.cardSection} aria-label="Báo cáo vi phạm">
        <h3 className={styles.sectionTitle}><ReviewIcon kind="flag" /> Báo cáo vi phạm <span>{item.report_count}</span></h3>
        {item.reports?.length ? (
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

      {item.status === 'resolved' && item.resolution_action && (
        <section className={styles.cardSection}>
          <h3 className={styles.sectionTitle}><ReviewIcon kind="check" /> {actionLabels[item.resolution_action] ?? item.resolution_action}</h3>
          {item.resolution_note && <p className={styles.preserved}>{item.resolution_note}</p>}
        </section>
      )}

      <details className={styles.analysis}>
        <summary>Phân tích AI <span>{aiStates[item.ai_state ?? ''] ?? 'Chưa có kết quả'}</span></summary>
        {item.ai_state === 'failed' && <p>Kiểm duyệt viên có thể xử lý hồ sơ khi AI chưa trả kết quả.</p>}
        {!isCurrent && <p>Phiên bản hiện tại đã thay đổi. Hãy xem bài viết để duyệt phiên bản mới.</p>}
        {isCurrent && item.ai_state === 'succeeded' && item.ai_result && (
          <>
            {step7 ? (
              <p>{step7Routes[step7.route]}{label && <> · {step7.label_source ? 'Nhãn theo quy tắc ' : 'Nhãn dự đoán '}<strong>{label}</strong></>}
                {' · Điểm rủi ro '}{(step7.violation_score * 100).toFixed(1)}%
              </p>
            ) : <p>Gợi ý {actionLabels[item.ai_result.recommendedAction] ?? item.ai_result.recommendedAction}</p>}
            {item.ai_result.categories.length > 0 && (
              <ul className={styles.reports}>
                {item.ai_result.categories.map((category, index) => (
                  <li key={index}><strong>{category.code}</strong><p>{category.explanation}</p><blockquote>{category.evidence}</blockquote></li>
                ))}
              </ul>
            )}
          </>
        )}
        {(item.analyzed_title || item.analyzed_content) && (
          <details className={styles.snapshot}>
            <summary>Nội dung gửi phân tích</summary>
            <p className={styles.preserved}>{item.analyzed_title}{'\n'}{item.analyzed_content}</p>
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
>>>>>>> 23fb634c (Cap nhat giao dien, kiem duyet va thong bao)
}
