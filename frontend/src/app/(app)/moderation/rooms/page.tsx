"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRoom } from "@/lib/rooms/context";
import { roomsApi, type PolicyAudit } from "@/lib/api/rooms";
import { Button } from "@/components/ui/Button";
import { ReviewIcon } from "@/components/ui/ReviewIcon";
import type { CreatingPolicy, Room } from "@/types";
import styles from "../moderation.module.css";

const creatingPolicies: Record<CreatingPolicy, { label: string; hint: string }> = {
  anyone: {
    label: "Mọi người dùng",
    hint: "Mọi người dùng đã đăng nhập đều có thể tạo bài viết trong phòng.",
  },
  staff_only: {
    label: "Chỉ kiểm duyệt viên và quản trị viên",
    hint: "Dùng cho phòng thông báo. Người dùng khác vẫn đọc và bình luận được.",
  },
};
const reviewPolicies: Record<Room["reviewPolicy"], { label: string; hint: string }> = {
  direct: {
    label: "Đăng ngay",
    hint: "Bài viết hiển thị ngay, kiểm duyệt viên có thể ẩn sau.",
  },
  approval: {
    label: "Cần duyệt",
    hint: "Bài viết chỉ xuất hiện sau khi được kiểm duyệt viên duyệt.",
  },
};

export default function RoomPoliciesPage() {
  const { rooms, selectedRoom, loading, refresh } = useRoom();
  const [id, setId] = useState("");
  const managed = rooms.filter((r) => r.canManage);
  const selected =
    managed.find((r) => r.id === id) ??
    managed.find((r) => r.id === selectedRoom?.id) ??
    managed[0];
  return (
    <section className={styles.page}>
      <header className={styles.header}>
        <div>
          <span className={styles.eyebrow}>
            <ReviewIcon /> Ai được tạo bài viết
          </span>
          <h1>Cấu hình phòng thảo luận</h1>
          <p className={styles.muted}>
            Chọn ai được tạo bài viết và bài viết mới có cần duyệt hay không.
          </p>
        </div>
        <Link href="/moderation">← Về trang duyệt bài viết</Link>
      </header>
      {loading ? (
        <p role="status">Đang tải phòng thảo luận…</p>
      ) : !selected ? (
        <div className={styles.empty}>
          <ReviewIcon />
          <h2>Chỉ kiểm duyệt viên và quản trị viên được cấu hình phòng thảo luận</h2>
        </div>
      ) : (
        <>
          <div className={styles.filters}>
            <label>
              Phòng thảo luận
              <select
                value={selected.id}
                onChange={(e) => setId(e.target.value)}
              >
                {managed.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <RoomPolicy
            key={`${selected.id}:${selected.reviewPolicy}:${selected.creatingPolicy}`}
            room={selected}
            onSaved={refresh}
          />
        </>
      )}
    </section>
  );
}

function RoomPolicy({
  room,
  onSaved,
}: {
  room: Room;
  onSaved: () => Promise<void>;
}) {
  const [review, setReview] = useState(room.reviewPolicy);
  const [posting, setPosting] = useState(room.creatingPolicy);
  const [history, setHistory] = useState<PolicyAudit[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let active = true;
    roomsApi
      .policyHistory(room.id)
      .then((audits) => {
        if (active) setHistory(audits);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [room.id, reload]);
  const readOnly = !room.canConfigurePolicy;
  const unchanged = review === room.reviewPolicy && posting === room.creatingPolicy;
  async function savePolicy() {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await roomsApi.config(room.id, { reviewPolicy: review, creatingPolicy: posting });
      setNotice("Đã lưu cấu hình phòng thảo luận.");
      await onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không thể lưu");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      {error && (
        <p className={styles.alert} role="alert">
          {error}{" "}
          <button
            disabled={busy}
            onClick={() => {
              setError("");
              setReload((r) => r + 1);
            }}
          >
            Thử lại
          </button>
        </p>
      )}
      {notice && (
        <p className={styles.notice} role="status">
          {notice}
        </p>
      )}
      <section className={styles.panel}>
        <div className={styles.header}>
          <h2>Ai được tạo bài viết</h2>
        </div>
        <div className={styles.policyOptions}>
          {(Object.keys(creatingPolicies) as CreatingPolicy[]).map((value) => (
            <label className={styles.policyOption} key={value}>
              <input
                type="radio"
                name="posting"
                checked={posting === value}
                disabled={busy || readOnly}
                onChange={() => setPosting(value)}
              />
              <span>
                <strong>{creatingPolicies[value].label}</strong>
                <span className={styles.muted}>{creatingPolicies[value].hint}</span>
              </span>
            </label>
          ))}
        </div>
      </section>
      <section className={styles.panel}>
        <div className={styles.header}>
          <h2>Duyệt bài viết mới</h2>
        </div>
        <p className={styles.muted}>
          Áp dụng cho bài viết mới. Bài viết đang chờ duyệt vẫn ở hàng chờ khi thay đổi.
        </p>
        <div className={styles.policyOptions}>
          {(Object.keys(reviewPolicies) as Room["reviewPolicy"][]).map((value) => (
            <label className={styles.policyOption} key={value}>
              <input
                type="radio"
                name="review"
                checked={review === value}
                disabled={busy || readOnly}
                onChange={() => setReview(value)}
              />
              <span>
                <strong>{reviewPolicies[value].label}</strong>
                <span className={styles.muted}>{reviewPolicies[value].hint}</span>
              </span>
            </label>
          ))}
        </div>
        <div className={styles.actions}>
          <Button
            disabled={busy || readOnly || unchanged}
            onClick={() => void savePolicy()}
          >
            Lưu cấu hình
          </Button>
        </div>
      </section>
      <details className={styles.panel}>
        <summary>Lịch sử thay đổi ({history.length})</summary>
        {history.map((audit) => (
          <div key={audit.id} className={styles.checks}>
            <p>
              {new Date(audit.created_at).toLocaleString("vi-VN")} · Người thực
              hiện: {audit.actor_id}
            </p>
            <p>Trước: {describe(audit.before)}</p>
            <p>Sau: {describe(audit.after)}</p>
          </div>
        ))}
      </details>
    </>
  );
}

function describe(value: Record<string, unknown>) {
  const keys: Record<string, string> = {
    reviewPolicy: "Duyệt bài viết",
    creatingPolicy: "Ai được tạo bài viết",
    // Bản ghi lịch sử trước khi chuyển sang DiscussionRoomConfig.
    postingPolicy: "Ai được tạo bài viết",
  };
  const labels: Record<string, string> = {
    direct: reviewPolicies.direct.label,
    approval: reviewPolicies.approval.label,
    anyone: creatingPolicies.anyone.label,
    staff_only: creatingPolicies.staff_only.label,
  };
  return Object.entries(value)
    .filter(([key]) => key in keys)
    .map(([key, v]) => `${keys[key]}: ${labels[String(v)] ?? String(v)}`)
    .join(" · ");
}
