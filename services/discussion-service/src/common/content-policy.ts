import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { Discussion } from '../discussions/entities/discussion.entity';
import { Comment } from '../comments/entities/comment.entity';
import { DiscussionRoom } from '../rooms/entities/discussion-room.entity';
import { GatewayUser } from './decorators/current-user.decorator';
import { PostStatus } from '../domain/discussion.constants';
import { RoomStatus } from '../domain/room.constants';
import { Role, isStaffRole } from '../domain/roles';

export function authenticated(user: GatewayUser): string {
  if (!user.id) throw new UnauthorizedException('Authentication required');
  return user.id;
}

export function isStaff(user: GatewayUser): boolean {
  return !!user.id && isStaffRole(user.role);
}

export function requireStaff(user: GatewayUser) {
  authenticated(user);
  if (!isStaff(user)) throw new ForbiddenException('Moderator or admin role required');
}

export function requireAdmin(user: GatewayUser) {
  authenticated(user);
  if (user.role !== Role.ADMIN) throw new ForbiddenException('Admin role required');
}

/** Bài viết đang hiển thị công khai (Discussion.visibility suy ra từ moderation_status). */
export function isPublic(post: Pick<Discussion, 'visibility'>): boolean {
  return post.visibility;
}

export function requireReadable(post: Pick<Discussion, 'visibility' | 'authorId'>, user: GatewayUser) {
  if (!isPublic(post) && !isStaff(user) && (!user.id || post.authorId !== user.id))
    throw new NotFoundException('Content not found');
}

export function requirePublic(post: Pick<Discussion, 'visibility'>) {
  if (!isPublic(post)) throw new BadRequestException('Post awaits approval');
}

export function canManage(authorId: string | null, user: GatewayUser): boolean {
  return !!user.id && (authorId === user.id || isStaff(user));
}

export function requireManager(authorId: string | null, user: GatewayUser) {
  authenticated(user);
  if (!canManage(authorId, user)) throw new ForbiddenException('You cannot modify this content');
}

export function requireOpen(post: Pick<Discussion, 'status'>) {
  if (post.status === PostStatus.CLOSED) throw new BadRequestException('This discussion is closed');
}

/** Thứ tự khóa: phòng -> bài viết -> nội dung con. Đổi trạng thái phòng chỉ khóa phòng. */
export async function lockRoomForWrite(manager: EntityManager, roomId: string, check = true) {
  const room = await manager
    .createQueryBuilder(DiscussionRoom, 'room')
    .select(['room.id', 'room.status'])
    .where('room.id = :roomId', { roomId })
    .setLock('pessimistic_read')
    .getOne();
  if (!room) throw new NotFoundException('Room not found');
  if (check && room.status !== RoomStatus.ACTIVE)
    throw new ForbiddenException('Room is not accepting new posts');
}

export async function lockPost(manager: EntityManager, id: string, writable = true): Promise<Discussion> {
  const found = await manager.findOneBy(Discussion, { id });
  if (!found) throw new NotFoundException('Discussion not found');
  await lockRoomForWrite(manager, found.discussionRoomId, writable);
  const post = await manager.findOne(Discussion, { where: { id }, lock: { mode: 'pessimistic_write' } });
  if (!post) throw new NotFoundException('Discussion not found');
  return post;
}

export async function lockCommentPost(manager: EntityManager, id: string) {
  const found = await manager.findOneBy(Comment, { id });
  if (!found) throw new NotFoundException('Comment not found');
  const post = await lockPost(manager, found.discussionId);
  const comment = await manager.findOneBy(Comment, { id });
  if (!comment) throw new NotFoundException('Comment not found');
  return { post, comment };
}
