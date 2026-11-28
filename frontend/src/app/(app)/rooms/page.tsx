"use client";
import Link from "next/link";
import { useRoom } from "@/lib/rooms/context";
import { ROOM_STATUS_LABELS } from "@/lib/constants";
export default function RoomsPage() {
  const { rooms, loading, error } = useRoom();
  return (
    <section>
      <h1>Danh sách phòng thảo luận</h1>
      <p>Phòng thảo luận chỉ đọc hoặc đã lưu trữ vẫn giữ bài viết theo quyền truy cập.</p>
      {loading && <p>Đang tải…</p>}
      {error && <p role="alert">{error}</p>}
      <ul>
        {rooms.map((room) => (
          <li key={room.id}>
            <Link href={`/rooms/${room.id}`}>{room.name}</Link> · {ROOM_STATUS_LABELS[room.status]}
          </li>
        ))}
      </ul>
    </section>
  );
}
