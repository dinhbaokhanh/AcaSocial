"use client";
import { useId, useRef, useState, type FormEvent } from 'react';
import { apiPost } from '@/lib/api/client';
import { REPORT_REASONS } from '@/lib/api/moderation';
import { useToast } from '@/lib/toast/context';
import { Button } from '@/components/ui/Button';
import { ReviewIcon } from '@/components/ui/ReviewIcon';
import { Select } from '@/components/ui/Select';
import { Textarea } from '@/components/ui/Textarea';
import styles from './ReportPost.module.css';

const reasons = [{ value: '', label: 'Chọn lý do báo cáo' }, ...REPORT_REASONS];

export function ReportPost({ id, version }: { id: string; version: number }) {
  const modal = useRef<HTMLDialogElement>(null);
  const controlId = useId();
  const toast = useToast();
  const [reason, setReason] = useState('');
  const [details, setDetails] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!reason || busy) return;
    setBusy(true);
    setError('');
    try {
      await apiPost('/api/content-reports', {
        entityType: 'discussion',
        entityId: id,
        contentVersion: version,
        reasonCode: reason,
        details: details.trim(),
      }, true);
      modal.current?.close();
      setReason('');
      setDetails('');
      toast.success('Đã tiếp nhận báo cáo.');
    } catch (error) {
      setError(error instanceof Error && error.message ? error.message : 'Không gửi được báo cáo. Vui lòng thử lại.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.report}>
      <Button
        id={`${controlId}-trigger`}
        type="button"
        size="sm"
        variant="outline"
        className={styles.trigger}
        iconLeft={<ReviewIcon kind="flag" />}
        aria-haspopup="dialog"
        aria-controls={`${controlId}-dialog`}
        onClick={(event) => {
          event.currentTarget.focus();
          setError('');
          modal.current?.showModal();
        }}
      >
        Báo cáo vi phạm
      </Button>

      <dialog
        ref={modal}
        id={`${controlId}-dialog`}
        className={styles.dialog}
        aria-labelledby={`${controlId}-title`}
        onCancel={(event) => { if (busy) event.preventDefault(); }}
      >
        <form className={styles.form} onSubmit={(event) => void submit(event)}>
          <h2 id={`${controlId}-title`} className={styles.title}>Báo cáo vi phạm</h2>
          <Select
            id={`${controlId}-reason`}
            label="Lý do báo cáo"
            options={reasons}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            disabled={busy}
            required
            autoFocus
          />
          <Textarea
            id={`${controlId}-details`}
            label="Mô tả thêm (không bắt buộc)"
            maxLength={2000}
            rows={4}
            value={details}
            onChange={(event) => setDetails(event.target.value)}
            disabled={busy}
          />
          {error && <p className={styles.error} role="alert">{error}</p>}
          <div className={styles.actions}>
            <Button type="button" variant="outline" disabled={busy} onClick={() => modal.current?.close()}>
              Hủy
            </Button>
            <Button type="submit" disabled={!reason} loading={busy}>
              {busy ? 'Đang gửi…' : 'Gửi báo cáo'}
            </Button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
