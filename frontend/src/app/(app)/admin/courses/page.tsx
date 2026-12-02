"use client";
import { useState } from "react";
import { useAuth } from "@/lib/auth/context";
import { Button } from "@/components/ui/Button";
import { CourseAdmin } from "@/components/admin/CourseAdmin";
import { MajorAdmin } from "@/components/admin/MajorAdmin";
import { TopicAdmin } from "@/components/admin/TopicAdmin";
import styles from "@/components/admin/CatalogAdmin.module.css";

const tabs = [
  ["courses", "Môn học"],
  ["majors", "Ngành học"],
  ["topics", "Chủ đề"],
] as const;

export default function Page() {
  const { user, isLoading } = useAuth();
  const [tab, setTab] = useState<(typeof tabs)[number][0]>("courses");
  if (isLoading) return <p>Đang kiểm tra quyền…</p>;
  if (user?.role !== "admin") return <p>Bạn không có quyền truy cập.</p>;
  return (
    <section className={styles.page}>
      <h1>Quản lý danh mục học thuật</h1>
      <nav className={styles.actions} aria-label="Loại danh mục">
        {tabs.map(([key, label]) => (
          <Button
            key={key}
            variant={tab === key ? "primary" : "outline"}
            aria-pressed={tab === key}
            onClick={() => setTab(key)}
          >
            {label}
          </Button>
        ))}
      </nav>
      {tab === "courses" && <CourseAdmin />}
      {tab === "majors" && <MajorAdmin />}
      {tab === "topics" && <TopicAdmin />}
    </section>
  );
}
