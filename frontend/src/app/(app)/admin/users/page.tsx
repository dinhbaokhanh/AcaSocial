'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/lib/auth/context';
import { adminApi } from '@/lib/api/admin';
import type { Role, User } from '@/types';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { ROLE_LABELS } from '@/lib/constants';
import { LoadingState } from '@/components/shared/LoadingState';

const roles: Role[] = ['student', 'teacher', 'moderator', 'admin'];

export default function AdminUsersPage() {
<<<<<<< HEAD
  const { user: actor } = useAuth();
  const [users, setUsers] = useState<User[]>([]);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setUsers((await adminApi.users()).data);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không tải được user');
    }
  }, []);
=======
  const { user: actor, isLoading } = useAuth();
  const { prompt } = useConfirm();
  const [query, setQuery] = useState('');
  const [role, setRole] = useState<Role | ''>('');
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [actionError, setActionError] = useState('');
  const [result, setResult] = useState<{ key: string; users?: User[]; pages?: number; total?: number; error?: string }>();
  const key = JSON.stringify([actor?.id, query, role, page, revision]);
  const current = result?.key === key ? result : undefined;
>>>>>>> 23fb634c (Cap nhat giao dien, kiem duyet va thong bao)

  useEffect(() => {
    if (actor?.role !== 'admin') return;
    const controller = new AbortController();
    void adminApi.users(page, query, role, controller.signal).then((response) => {
      if (controller.signal.aborted) return;
      const pages = Math.max(1, response.meta.totalPages);
      if (page > pages) setPage(pages);
      else setResult({ key, users: response.data, total: response.meta.totalItems, pages });
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) setResult({ key, error: error instanceof Error ? error.message : 'Không tải được danh sách người dùng.' });
    });
    return () => controller.abort();
  }, [actor?.role, key, page, query, role]);

  // Chỉ để hiển thị; quyền admin được kiểm tra lại ở gateway và identity-service.
  if (isLoading) return <LoadingState label="Đang tải quyền quản trị…" />;
  if (actor?.role !== 'admin') return <p>Bạn không có quyền truy cập.</p>;

  async function change(user: User, role: Role) {
<<<<<<< HEAD
    if (role === user.role) return;
    const reason = window.prompt('Lý do thay đổi quyền (bắt buộc):', '')?.trim();
    if (!reason || reason.length < 5) return;
=======
    if (role === user.role || busy) return;
    setBusy(true);
    setActionError('');
    setNotice('');
>>>>>>> 23fb634c (Cap nhat giao dien, kiem duyet va thong bao)
    try {
      const reason = await prompt({
        title: `Đổi quyền của ${user.fullName}?`,
        message: `${ROLE_LABELS[user.role]} → ${ROLE_LABELS[role]}. Lý do sẽ được ghi vào nhật ký quản trị.`,
        label: 'Lý do thay đổi quyền',
        placeholder: 'Ví dụ: được phân công làm kiểm duyệt viên của khoa',
        minLength: 5,
        confirmLabel: 'Đổi quyền',
      });
      if (!reason) return;
      await adminApi.changeRole(user.id, role, reason);
      setNotice(`Đã cập nhật quyền của ${user.fullName}.`);
      setRevision((value) => value + 1);
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Không đổi được quyền');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section>
<<<<<<< HEAD
      <h1>Quản lý quyền người dùng</h1>
      {error && <p role="alert">{error}</p>}
=======
      <h1>Phân quyền người dùng</h1>
      <form style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'end', gap: 12, marginBlock: 16 }} onSubmit={(event) => {
        event.preventDefault();
        setQuery(String(new FormData(event.currentTarget).get('search') ?? '').trim());
        setPage(1);
      }}>
        <Input id="admin-user-search" name="search" type="search" label="Tìm tài khoản" placeholder="Tên, tên đăng nhập hoặc email" />
        <Button type="submit" variant="outline">Tìm</Button>
        <label>
          Vai trò{' '}
          <select value={role} onChange={(event) => { setRole(event.target.value as Role | ''); setPage(1); }}>
            <option value="">Tất cả</option>
            {roles.map((value) => <option key={value} value={value}>{ROLE_LABELS[value]}</option>)}
          </select>
        </label>
      </form>
      {actionError && <p role="alert">{actionError}</p>}
      {notice && <p role="status">{notice}</p>}
      {!current && <LoadingState label="Đang tải danh sách người dùng…" />}
      {current?.error && <p role="alert">{current.error}</p>}
      {current?.total === 0 && <p>Không tìm thấy tài khoản.</p>}
      {current?.total ? <p>{current.total} tài khoản</p> : null}
>>>>>>> 23fb634c (Cap nhat giao dien, kiem duyet va thong bao)
      <div style={{ display: 'grid', gap: 10 }}>
        {current?.users?.map((user) => (
          <article
            key={user.id}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              border: '1px solid var(--color-outline)',
              padding: 12,
              borderRadius: 10,
            }}
          >
            <div>
              <strong>{user.fullName}</strong>
              <div>{user.email}</div>
            </div>
            <select
              aria-label={`Vai trò của ${user.fullName}`}
              value={user.role}
              disabled={busy || user.id === actor.id}
              onChange={(e) => void change(user, e.target.value as Role)}
            >
              {roles.map((role) => (
                <option key={role} value={role}>{ROLE_LABELS[role]}</option>
              ))}
            </select>
          </article>
        ))}
      </div>
      <nav aria-label="Phân trang người dùng" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 12 }}>
        <Button variant="ghost" disabled={!current || busy} onClick={() => setRevision((value) => value + 1)}>Tải lại</Button>
        {current?.pages !== undefined && current.pages > 1 && <>
          <Button variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Trang trước</Button>
          <span>Trang {page}/{current.pages}</span>
          <Button variant="outline" disabled={page >= current.pages} onClick={() => setPage(page + 1)}>Trang sau</Button>
        </>}
      </nav>
    </section>
  );
}
