'use client';

import { Suspense, use, useEffect, useState } from 'react';
import { Feed } from '../../_components/Feed';
import { LoadingState } from '@/components/shared/LoadingState';
import { tagsApi } from '@/lib/api/tags';

interface TagDetailPageProps {
  params: Promise<{ id: string }>;
}

export default function TagDetailPage({ params }: TagDetailPageProps) {
  const { id } = use(params);
  const [name, setName] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    tagsApi.get(id).then((tag) => { if (active) setName(tag.name); }).catch(() => {});
    return () => { active = false; };
  }, [id]);

  const label = name ?? 'đã chọn';
  return (
    <Suspense fallback={<LoadingState label="Đang tải bài viết theo tag…" />}>
      <Feed
        fixedTag={id}
        title={`Bài viết gắn tag #${label}`}
        description={`Các bài viết được gắn tag #${label}.`}
      />
    </Suspense>
  );
}
