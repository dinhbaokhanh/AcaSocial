import { ApiRequestError, apiGet, apiPost, apiPatch, apiPut, apiDelete } from './client';
import type { MajorCourse, PaginatedResponse } from '@/types';
export interface CatalogItem { id: string; code: string | null; name: string; description: string; status: 'active' | 'inactive'; createdAt?: string; updatedAt?: string; }
export interface Topic { id: string; code: string; name: string; description: string; keywords: string[]; parentTopicId: string | null; status: 'active' | 'inactive'; createdAt?: string; updatedAt?: string; }
/** Môn học trong danh sách quản trị: kèm số ngành, số chủ đề và id các liên kết ngành – môn (phòng môn học gắn vào đây). */
export interface CourseItem extends CatalogItem { metadataVersion: number; majorCount: number; topicCount: number; majorCourseIds: string[]; }
export interface MajorItem extends CatalogItem { courseCount: number; }
export interface TopicItem extends Topic { courseCount: number; }
export interface CourseTopic { id: string; courseId: string; topicId: string; relevanceWeight: number | null; topic: Topic; }

// Đọc hết các trang (limit tối đa của backend là 100).
async function allPages<T>(path: string) {
  const rows: T[] = [];
  for (let page = 1; ; page++) {
    const response = await apiGet<PaginatedResponse<T>>(`${path}?page=${page}&limit=100`, true);
    rows.push(...response.data);
    if (page >= response.meta.totalPages) return rows;
  }
}

export const academicApi = {
  courses: () => allPages<CourseItem>('/api/courses'),
  majors: () => allPages<MajorItem>('/api/majors'),
  createMajor: (body: { code: string; name: string; description: string }) => apiPost<CatalogItem>('/api/majors', body, true),
  updateMajor: (id: string, body: { name?: string; description?: string; status?: 'active' | 'inactive' }) => apiPatch<CatalogItem>(`/api/majors/${id}`, body),
  createCourse: (body: { code: string; name: string; description: string }) => apiPost<CatalogItem>('/api/courses', body, true),
  updateCourse: (id: string, body: { name: string; description: string; expectedVersion: number }) => apiPatch<CatalogItem>(`/api/courses/${id}`, body),
  addMajorCourse: (body: { courseId: string; majorId: string }) => apiPost<MajorCourse>('/api/major-courses', body, true),
  removeMajorCourse: (id: string) => apiDelete<void>(`/api/major-courses/${id}`),
  majorCourses: (majorId: string) => apiGet<MajorCourse[]>(`/api/majors/${majorId}/courses`),
  topics: () => allPages<TopicItem>('/api/topics'),
  createTopic: (body: { code: string; name: string; description: string; keywords: string[]; parentTopicId: string | null }) => apiPost<Topic>('/api/topics', body, true),
  updateTopic: (id: string, body: { name: string; description: string; keywords: string[]; parentTopicId: string | null; status: 'active' | 'inactive' }) => apiPatch<Topic>(`/api/topics/${id}`, body),
  courseTopics: (courseId: string) => apiGet<CourseTopic[]>(`/api/courses/${courseId}/topics`),
  // PUT thay toàn bộ danh sách; truyền lại relevanceWeight cũ.
  setCourseTopics: (courseId: string, topics: { topicId: string; relevanceWeight: number | null }[]) => apiPut<CourseTopic[]>(`/api/courses/${courseId}/topics`, { topics }),
};

export const isConflict = (e: unknown) => e instanceof ApiRequestError && e.status === 409;
