import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager, In } from 'typeorm';
import { GatewayUser } from '../common/decorators/current-user.decorator';
import { authenticated, isStaff, requireAdmin, requireStaff } from '../common/content-policy';
import { AcademicReferenceService } from '../common/academic-reference.service';
import { OutboxService } from '../events/outbox.service';
import { CatalogAuditAction, recordCatalogAudit } from '../common/infra-audit';
import { CreateRoomDto, ListRoomsQueryDto, UpdateRoomConfigDto, UpdateRoomDto, UpdateRoomStatusDto } from './room.dto';
import { DiscussionRoom } from './entities/discussion-room.entity';
import { DiscussionRoomConfig } from './entities/discussion-room-config.entity';
import { DiscussionRoomConfigAudit } from './entities/discussion-room-config-audit.entity';
import { RoomAcademicBinding } from './entities/room-academic-binding.entity';
import { Discussion } from '../discussions/entities/discussion.entity';
import {
  ACADEMIC_ROOM_TYPES, CreatingPolicy, DEFAULT_ROOM_CONFIG, PostPermission, ReviewPolicy,
  ROOM_STATUS_TRANSITIONS, RoomStatus, RoomType,
} from '../domain/room.constants';
import { isOneOf } from '../domain/enum.util';

type RoomPolicy = Pick<DiscussionRoomConfig, 'creatingPolicy' | 'reviewPolicy'>;

/** Quyền đăng bài hiệu lực: tra bảng theo (trạng thái phòng, vai trò, chính sách) thay vì rải điều kiện. */
export function postPermission(room: Pick<DiscussionRoom, 'status'>, config: RoomPolicy, user: GatewayUser): PostPermission {
  if (!user.id || room.status !== RoomStatus.ACTIVE) return PostPermission.BLOCKED;
  if (isStaff(user)) return PostPermission.DIRECT;
  if (config.creatingPolicy === CreatingPolicy.STAFF_ONLY) return PostPermission.BLOCKED;
  return config.reviewPolicy === ReviewPolicy.APPROVAL ? PostPermission.APPROVAL : PostPermission.DIRECT;
}

@Injectable()
export class RoomsService {
  constructor(
    private readonly db: DataSource,
    private readonly academic: AcademicReferenceService,
    private readonly outbox: OutboxService,
  ) {}

  async create(dto: CreateRoomDto, user: GatewayUser) {
    requireAdmin(user);
    const actor = user.id!;
    const parent = dto.parentDiscussionRoomId
      ? await this.db.getRepository(DiscussionRoom).findOneBy({ id: dto.parentDiscussionRoomId })
      : null;
    if (dto.parentDiscussionRoomId && !parent) throw new BadRequestException('Parent room not found');
    const binding = await this.resolveBinding(dto, parent);

    const roomId = await this.db.transaction(async (m) => {
      if (isOneOf(ACADEMIC_ROOM_TYPES, dto.roomType)) await this.assertCanonicalFree(m, dto.roomType, binding!);
      const room = await m.save(DiscussionRoom, m.create(DiscussionRoom, {
        name: dto.name,
        description: dto.description ?? '',
        roomType: dto.roomType,
        parentDiscussionRoomId: parent?.id ?? null,
        status: RoomStatus.ACTIVE,
        createdBy: actor,
        updatedBy: actor,
      }));
      await m.insert(DiscussionRoomConfig, {
        discussionRoomId: room.id,
        creatingPolicy: dto.creatingPolicy ?? DEFAULT_ROOM_CONFIG.creatingPolicy,
        reviewPolicy: dto.reviewPolicy ?? DEFAULT_ROOM_CONFIG.reviewPolicy,
      });
      if (binding) await m.insert(RoomAcademicBinding, { ...binding, discussionRoomId: room.id });
      await recordCatalogAudit(m, { entityId: room.id, actorId: actor, action: CatalogAuditAction.ROOM_CREATED, after: room });
      await this.outbox.event(m, 'room.created', { roomId: room.id, roomType: room.roomType });
      return room.id;
    });
    return this.findOne(roomId);
  }

  /** Liên kết học thuật của phòng mới: phòng ngành tự khai báo, phòng môn lấy từ ngữ cảnh ngành–môn, phòng khác kế thừa từ phòng cha. */
  private async resolveBinding(dto: CreateRoomDto, parent: DiscussionRoom | null) {
    if (dto.roomType === RoomType.MAJOR) {
      if (!dto.majorId) throw new BadRequestException('Major room requires majorId');
      await this.academic.major(dto.majorId);
      return { majorId: dto.majorId, majorCourseId: null };
    }
    if (dto.roomType === RoomType.COURSE) {
      if (parent?.roomType !== RoomType.MAJOR)
        throw new BadRequestException('Course room must be a child of a major room');
      if (!dto.majorCourseId) throw new BadRequestException('Course room requires majorCourseId');
      const context = await this.academic.context(dto.majorCourseId);
      const parentBinding = await this.binding(parent.id);
      if (!parentBinding || parentBinding.majorId !== context.majorId)
        throw new BadRequestException('Course does not belong to the parent major room');
      return { majorId: context.majorId, majorCourseId: context.majorCourseId };
    }
    const inherited = parent ? await this.binding(parent.id) : null;
    return inherited ? { majorId: inherited.majorId, majorCourseId: inherited.majorCourseId } : null;
  }

  /** Mỗi ngành/môn chỉ có một phòng chính thức; khóa tư vấn tránh hai admin tạo trùng cùng lúc. */
  private async assertCanonicalFree(
    m: EntityManager,
    roomType: RoomType,
    binding: { majorId: string; majorCourseId: string | null },
  ) {
    const key = roomType === RoomType.MAJOR ? binding.majorId : binding.majorCourseId;
    await m.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`canonical:${roomType}:${key}`]);
    const qb = m.createQueryBuilder(RoomAcademicBinding, 'b')
      .innerJoin('b.discussionRoom', 'room')
      .where('room.roomType = :roomType', { roomType });
    if (roomType === RoomType.MAJOR) qb.andWhere('b.majorId = :key', { key });
    else qb.andWhere('b.majorCourseId = :key', { key });
    if (await qb.getExists()) throw new ConflictException('Canonical room already exists');
  }

  async update(id: string, dto: UpdateRoomDto, user: GatewayUser) {
    requireAdmin(user);
    if (dto.name === undefined && dto.description === undefined) throw new BadRequestException('No changes supplied');
    await this.db.transaction(async (m) => {
      const room = await m.findOne(DiscussionRoom, { where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!room) throw new NotFoundException('Room not found');
      const before = { ...room };
      if (dto.name !== undefined) room.name = dto.name;
      if (dto.description !== undefined) room.description = dto.description;
      room.updatedBy = user.id!;
      await m.save(room);
      await recordCatalogAudit(m, { entityId: id, actorId: user.id!, action: CatalogAuditAction.ROOM_UPDATED, before, after: room });
    });
    return this.findOne(id);
  }

  async updateStatus(id: string, dto: UpdateRoomStatusDto, user: GatewayUser) {
    requireAdmin(user);
    await this.db.transaction(async (m) => {
      const room = await m.findOne(DiscussionRoom, { where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!room) throw new NotFoundException('Room not found');
      if (!ROOM_STATUS_TRANSITIONS[room.status]?.includes(dto.status))
        throw new BadRequestException('Invalid room status transition');
      const before = { ...room };
      room.status = dto.status;
      room.updatedBy = user.id!;
      await m.save(room);
      await recordCatalogAudit(m, {
        entityId: id, actorId: user.id!, action: CatalogAuditAction.ROOM_STATUS_CHANGED,
        before, after: { ...room, reason: dto.reason },
      });
    });
    return this.findOne(id);
  }

  async list(query: ListRoomsQueryDto, user: GatewayUser) {
    const qb = this.db.getRepository(DiscussionRoom).createQueryBuilder('room');
    if (query.type) qb.andWhere('room.roomType = :type', { type: query.type });
    if (query.parentDiscussionRoomId)
      qb.andWhere('room.parentDiscussionRoomId = :parent', { parent: query.parentDiscussionRoomId });
    const rooms = await qb.orderBy('room.name', 'ASC').getMany();
    const ids = rooms.map((room) => room.id);
    const [configs, bindings, counts] = await Promise.all([
      this.configs(ids),
      ids.length ? this.db.getRepository(RoomAcademicBinding).findBy({ discussionRoomId: In(ids) }) : ([] as RoomAcademicBinding[]),
      // Số bài đang hiển thị trong phòng, để client sắp xếp phòng theo mức độ hoạt động.
      ids.length
        ? this.db.getRepository(Discussion).createQueryBuilder('d')
            .select('d.discussionRoomId', 'roomId').addSelect('count(*)::int', 'count')
            .where('d.discussionRoomId IN (:...ids)', { ids }).andWhere('d.visibility = true')
            .groupBy('d.discussionRoomId').getRawMany<{ roomId: string; count: number }>()
        : ([] as { roomId: string; count: number }[]),
    ]);
    return rooms.map((room) => this.present(room, configs.get(room.id)!, bindings.find((b) => b.discussionRoomId === room.id) ?? null, user, counts.find((c) => c.roomId === room.id)?.count ?? 0));
  }

  async findOne(id: string, user: GatewayUser = { id: null, role: null }) {
    const room = await this.db.getRepository(DiscussionRoom).findOneBy({ id });
    if (!room) throw new NotFoundException('Room not found');
    const [configs, binding] = await Promise.all([this.configs([id]), this.binding(id)]);
    return this.present(room, configs.get(id)!, binding, user);
  }

  private present(room: DiscussionRoom, config: RoomPolicy, binding: RoomAcademicBinding | null, user: GatewayUser, postCount?: number) {
    const staff = isStaff(user);
    return {
      ...room,
      creatingPolicy: config.creatingPolicy,
      reviewPolicy: config.reviewPolicy,
      academicBinding: binding,
      effectivePostPermission: postPermission(room, config, user),
      canManage: staff,
      canConfigurePolicy: staff,
      ...(postCount === undefined ? {} : { postCount }),
    };
  }

  /** Cấu hình của từng phòng, thiếu thì dùng mặc định. */
  async configs(roomIds: string[], m: EntityManager = this.db.manager) {
    const rows = roomIds.length ? await m.findBy(DiscussionRoomConfig, { discussionRoomId: In(roomIds) }) : [];
    return new Map<string, RoomPolicy>(roomIds.map((id) => [
      id, rows.find((r) => r.discussionRoomId === id) ?? { ...DEFAULT_ROOM_CONFIG },
    ]));
  }

  async assertCanPost(roomId: string, user: GatewayUser) {
    authenticated(user);
    const room = await this.db.getRepository(DiscussionRoom).findOneBy({ id: roomId });
    if (!room) throw new NotFoundException('Room not found');
    const config = (await this.configs([roomId])).get(roomId)!;
    const permission = postPermission(room, config, user);
    if (permission === PostPermission.BLOCKED)
      throw new ForbiddenException(room.status !== RoomStatus.ACTIVE
        ? 'Room is not accepting new posts'
        : 'Only moderators and admins can post in this room');
    return { room, binding: await this.binding(roomId), requiresApproval: permission === PostPermission.APPROVAL };
  }

  async policyHistory(roomId: string, user: GatewayUser) {
    requireStaff(user);
    return this.db.getRepository(DiscussionRoomConfigAudit).createQueryBuilder('a')
      .innerJoin('a.discussionRoomConfig', 'c')
      .where('c.discussionRoomId = :roomId', { roomId })
      .orderBy('a.createdAt', 'DESC')
      .take(50)
      .getMany();
  }

  async updateConfig(roomId: string, dto: UpdateRoomConfigDto, user: GatewayUser) {
    requireStaff(user);
    if (dto.creatingPolicy === undefined && dto.reviewPolicy === undefined)
      throw new BadRequestException('No changes supplied');
    await this.db.transaction(async (m) => {
      const room = await m.findOne(DiscussionRoom, { where: { id: roomId }, lock: { mode: 'pessimistic_write' } });
      if (!room) throw new NotFoundException('Room not found');
      let config = await m.findOneBy(DiscussionRoomConfig, { discussionRoomId: roomId });
      config ??= m.create(DiscussionRoomConfig, { discussionRoomId: roomId, ...DEFAULT_ROOM_CONFIG });
      const old = { creatingPolicy: config.creatingPolicy, reviewPolicy: config.reviewPolicy };
      if (dto.creatingPolicy !== undefined) config.creatingPolicy = dto.creatingPolicy;
      if (dto.reviewPolicy !== undefined) config.reviewPolicy = dto.reviewPolicy;
      if (config.id && config.creatingPolicy === old.creatingPolicy && config.reviewPolicy === old.reviewPolicy) return;
      config = await m.save(config);
      room.updatedBy = user.id!;
      await m.save(room);
      await m.insert(DiscussionRoomConfigAudit, {
        oldCreatingPolicy: old.creatingPolicy,
        oldReviewPolicy: old.reviewPolicy,
        newCreatingPolicy: config.creatingPolicy,
        newReviewPolicy: config.reviewPolicy,
        changedBy: user.id!,
        discussionRoomConfigId: config.id,
      });
    });
    return this.findOne(roomId, user);
  }

  binding(roomId: string) {
    return this.db.getRepository(RoomAcademicBinding).findOneBy({ discussionRoomId: roomId });
  }
}
