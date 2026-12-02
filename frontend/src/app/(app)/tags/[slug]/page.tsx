'use client';

import { Suspense, use } from 'react';
import { Feed } from '../../_components/Feed';
import { LoadingState } from '@/components/shared/LoadingState';

interface TagDetailPageProps {
  params: Promise<{ slug: string }>;
}

export default function TagDetailPage({ params }: TagDetailPageProps) {
  const { slug } = use(params);
  const decodedSlug = decodeURIComponent(slug);

  return (
    <Suspense fallback={<LoadingState label="Đang tải bài viết theo tag…" />}>
      <Feed
        fixedTag={decodedSlug}
        title={`Bài viết gắn tag #${decodedSlug}`}
        description={`Các bài viết được gắn tag #${decodedSlug}.`}
      />
    </Suspense>
  );
}
