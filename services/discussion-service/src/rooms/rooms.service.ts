import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { GatewayUser } from '../common/decorators/current-user.decorator';
import { authenticated } from '../common/content-policy';
import { AcademicReferenceService } from '../common/academic-reference.service';
import { OutboxService } from '../events/outbox.service';
import {
  UpdateRoomDto,
  CreateRoomDto,
  CreateRoomRuleDto,
  UpdateRoomStatusDto,
  UpdateRoomPolicyDto,
} from './room.dto';
import {
  PostingPolicy,
  Room,
  RoomAcademicBinding,
  RoomRule,
  RoomStatus,
  RoomType,
} from './room.entity';

function isStaff(user: GatewayUser): boolean {
  return !!user.id && ['admin', 'moderator'].includes(user.role ?? '');
}

@Injectable()
export class RoomsService {
  constructor(
    private readonly db: DataSource,
    private readonly academic: AcademicReferenceService,
    private readonly outbox: OutboxService,
  ) {}

  async create(dto: CreateRoomDto, user: GatewayUser) {
    const actor = authenticated(user);
    if (user.role !== 'admin')
      throw new ForbiddenException('Admin role required');
    if (dto.startAt && dto.endAt && dto.endAt <= dto.startAt)
      throw new BadRequestException('endAt must be after startAt');

    const parent = dto.parentRoomId
      ? await this.db.getRepository(Room).findOneBy({ id: dto.parentRoomId })
      : null;
    if (dto.parentRoomId && !parent)
      throw new BadRequestException('Parent room not found');
    if (dto.roomType === RoomType.COURSE && parent?.roomType !== RoomType.MAJOR)
      throw new BadRequestException(
        'Course room must be a child of a major room',
      );

    let context: Awaited<
      ReturnType<AcademicReferenceService['context']>
    > | null = null;
    if (dto.roomType === RoomType.COURSE) {
      if (!dto.majorCourseId)
        throw new BadRequestException('Course room requires majorCourseId');
      context = await this.academic.context(dto.majorCourseId);
      const parentBinding = await this.binding(parent!.id);
      if (!parentBinding || parentBinding.majorId !== context.majorId)
        throw new BadRequestException(
          'Course does not belong to the parent major room',
        );
    }
    if (dto.roomType === RoomType.MAJOR && !dto.majorId)
      throw new BadRequestException('Major room requires majorId');
    if (dto.roomType === RoomType.MAJOR)
      await this.academic.major(dto.majorId!);
    if (dto.roomType === RoomType.MAJOR) {
      const existing = await this.db
        .getRepository(RoomAcademicBinding)
        .createQueryBuilder('binding')
        .innerJoin(Room, 'room', 'room.id = binding.roomId')
        .where('binding.majorId = :majorId', { majorId: dto.majorId })
        .andWhere('room.roomType = :type', { type: RoomType.MAJOR })
        .getOne();
      if (existing)
        throw new ConflictException('Canonical major room already exists');
    }
    if (dto.roomType === RoomType.COURSE) {
      const existing = await this.db
        .getRepository(RoomAcademicBinding)
        .createQueryBuilder('binding')
        .innerJoin(Room, 'room', 'room.id = binding.roomId')
        .where('binding.majorCourseId = :id', {
          id: dto.majorCourseId,
        })
        .andWhere('room.roomType = :type', { type: RoomType.COURSE })
        .getOne();
      if (existing)
        throw new ConflictException('Canonical course room already exists');
    }

    try {
      const roomId = await this.db.transaction(async (manager) => {
        if ([RoomType.MAJOR, RoomType.COURSE].includes(dto.roomType)) {
          const key = dto.roomType === RoomType.MAJOR ? dto.majorId : dto.majorCourseId;
          await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`canonical:${dto.roomType}:${key}`]);
          const existing = await manager.query(`SELECT r.id FROM rooms r JOIN room_academic_bindings b ON b.room_id = r.id WHERE r.room_type = $1 AND ${dto.roomType === RoomType.MAJOR ? 'b.major_id' : 'b.major_course_id'} = $2`, [dto.roomType, key]);
          if (existing.length) throw new ConflictException('Canonical room already exists');
        }
        const room = await manager.save(
          Room,
          manager.create(Room, {
            slug: dto.slug,
            name: dto.name,
            description: dto.description ?? '',
            roomType: dto.roomType,
            parentRoomId: dto.parentRoomId ?? null,
            postingPolicy: dto.postingPolicy ?? PostingPolicy.ANYONE,
            reviewPolicy: dto.reviewPolicy ?? 'direct',
            status:
              dto.roomType === RoomType.EVENT &&
              dto.startAt &&
              dto.startAt > new Date()
                ? RoomStatus.DRAFT
                : RoomStatus.ACTIVE,
            createdBy: actor,
            startAt: dto.startAt ?? null,
            endAt: dto.endAt ?? null,
          }),
        );
        let binding: Partial<RoomAcademicBinding> | null = null;
        if (dto.roomType === RoomType.MAJOR)
          binding = {
            roomId: room.id,
            majorId: dto.majorId!,
            courseId: null,
            majorCourseId: null,
          };
        else if (context)
          binding = {
            roomId: room.id,
            majorId: context.majorId,
            courseId: context.courseId,
            majorCourseId: context.majorCourseId,
          };
        else if (parent) {
          const inherited = await manager.findOneBy(RoomAcademicBinding, {
            roomId: parent.id,
          });
          if (inherited)
            binding = {
              roomId: room.id,
              majorId: inherited.majorId,
              courseId: inherited.courseId,
              majorCourseId: inherited.majorCourseId,
            };
        }
        if (binding)
          await manager.save(
            RoomAcademicBinding,
            manager.create(RoomAcademicBinding, binding),
          );
        await manager.query('INSERT INTO catalog_audits(entity_id,actor_id,action,after) VALUES($1,$2,$3,$4)', [room.id, actor, 'room.created', JSON.stringify(room)]);
        await this.outbox.event(manager, 'room.created', {
          roomId: room.id,
          roomType: room.roomType,
        });
        return room.id;
      });
      return this.findOne(roomId);
    } catch (error) {
      if ((error as { code?: string }).code === '23505')
        throw new ConflictException(
          'Room slug or academic binding already exists',
        );
      throw error;
    }
  }

  async update(id: string, dto: UpdateRoomDto, user: GatewayUser) {
    const actor = authenticated(user);
    if (user.role !== 'admin') throw new ForbiddenException('Admin role required');
    if (dto.name === undefined && dto.description === undefined) throw new BadRequestException('No changes supplied');
    await this.db.transaction(async m => {
      const before = await m.findOne(Room, { where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!before) throw new NotFoundException('Room not found');
      const changes = { ...(dto.name !== undefined ? { name: dto.name } : {}), ...(dto.description !== undefined ? { description: dto.description } : {}) };
      const result = await m.createQueryBuilder().update(Room).set({ ...changes, metadataVersion: () => 'metadata_version + 1' }).where('id = :id AND metadata_version = :version', { id, version: dto.expectedVersion }).execute();
      if (!result.affected) throw new ConflictException('Content changed; reload before editing');
      await m.query('INSERT INTO catalog_audits(entity_id,actor_id,action,before,after) VALUES($1,$2,$3,$4,$5)', [id, actor, 'room.updated', JSON.stringify(before), JSON.stringify({ ...before, ...changes, metadataVersion: before.metadataVersion + 1 })]);
    });
    return this.findOne(id);
  }

  async list(
    type?: RoomType,
    parentRoomId?: string,
    user: GatewayUser = { id: null, role: null },
  ) {
    const qb = this.db.getRepository(Room).createQueryBuilder('room');
    if (type) qb.andWhere('room.roomType = :type', { type });
    if (parentRoomId)
      qb.andWhere('room.parentRoomId = :parentRoomId', { parentRoomId });
    const rooms = await qb.orderBy('room.name', 'ASC').getMany();
    const bindings = rooms.length
      ? await this.db
          .getRepository(RoomAcademicBinding)
          .createQueryBuilder('b')
          .where('b.roomId IN (:...ids)', { ids: rooms.map((room) => room.id) })
          .getMany()
      : [];
    // Số bài đang hiển thị trong room, để client sắp xếp room theo mức độ hoạt động.
    const postCounts = new Map<string, number>(
      rooms.length
        ? (
            await this.db.query(
              `SELECT room_id, count(*)::int AS count FROM discussions
               WHERE room_id = ANY($1::uuid[]) AND deleted_at IS NULL AND visibility = 'visible'
               GROUP BY room_id`,
              [rooms.map((room) => room.id)],
            )
          ).map((row: { room_id: string; count: number }) => [row.room_id, row.count])
        : [],
    );
    const staff = isStaff(user);
    return rooms.map((room) => ({
      ...room,
      effectivePostPermission: user.id ? this.postPermission(room, user) : 'blocked',
      canManage: staff,
      canConfigurePolicy: staff,
      academicBinding: bindings.find((b) => b.roomId === room.id) ?? null,
      postCount: postCounts.get(room.id) ?? 0,
    }));
  }

  async findOne(idOrSlug: string) {
    const repo = this.db.getRepository(Room);
    const isUuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        idOrSlug,
      );
    const room = await repo.findOne({
      where: isUuid ? { id: idOrSlug } : { slug: idOrSlug },
    });
    if (!room) throw new NotFoundException('Room not found');
    return { ...room, academicBinding: await this.binding(room.id) };
  }

  async assertCanPost(roomId: string, user: GatewayUser) {
    authenticated(user);
    const room = await this.db.getRepository(Room).findOneBy({ id: roomId });
    if (!room) throw new NotFoundException('Room not found');
    const permission = this.postPermission(room, user);
    if (permission === 'blocked')
      throw new ForbiddenException(
        room.status !== RoomStatus.ACTIVE
          ? 'Room is not accepting new posts'
          : 'Only moderators and admins can post in this room',
      );
    return {
      room,
      binding: await this.binding(roomId),
      requiresApproval: permission === 'approval',
    };
  }

  requireStaff(user: GatewayUser) {
    authenticated(user);
    if (!isStaff(user))
      throw new ForbiddenException('Moderator or admin role required');
  }

  async addRule(roomId: string, dto: CreateRoomRuleDto, user: GatewayUser) {
    this.requireStaff(user);
    return this.db.transaction(async (manager) => {
      const room = await manager.findOne(Room, {
        where: { id: roomId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!room) throw new NotFoundException('Room not found');
      const previous = await manager.getRepository(RoomRule).findOne({
        where: { roomId, ruleCode: dto.ruleCode, active: true },
        order: { version: 'DESC' },
      });
      if (previous) {
        previous.active = false;
        await manager.save(previous);
      }
      const rule = await manager.save(
        RoomRule,
        manager.create(RoomRule, {
          roomId,
          ...dto,
          version: (previous?.version ?? 0) + 1,
          active: true,
        }),
      );
      room.rulesVersion += 1;
      await manager.save(room);
      await this.outbox.event(manager, 'room.rules.changed', {
        roomId,
        rulesVersion: room.rulesVersion,
      });
      return rule;
    });
  }

  async updateStatus(
    roomId: string,
    dto: UpdateRoomStatusDto,
    user: GatewayUser,
  ) {
    const actor = authenticated(user);
    if (user.role !== 'admin') throw new ForbiddenException('Admin role required');
    return this.db.transaction(async m => {
      const room = await m.findOne(Room, { where: { id: roomId }, lock: { mode: 'pessimistic_write' } });
      if (!room) throw new NotFoundException('Room not found');
      if (room.metadataVersion !== dto.expectedVersion) throw new ConflictException('Content changed; reload before editing');
      const allowed: Record<string, string[]> = { draft: ['active'], active: ['read_only'], read_only: ['active', 'archived'], archived: ['active'] };
      if (!allowed[room.status]?.includes(dto.status)) throw new BadRequestException('Invalid room status transition');
      const before = { ...room };
      room.status = dto.status as RoomStatus;
      room.metadataVersion += 1;
      await m.save(Room, room);
      await m.query('INSERT INTO catalog_audits(entity_id,actor_id,action,before,after) VALUES($1,$2,$3,$4,$5)', [roomId, actor, 'room.status.changed', JSON.stringify(before), JSON.stringify({ ...room, reason: dto.reason })]);
      return room;
    });
  }

  /** Quyền đăng bài của người dùng trong room: đăng trực tiếp, chờ duyệt hoặc bị chặn. */
  postPermission(
    room: Room,
    user: GatewayUser,
  ): 'direct' | 'approval' | 'blocked' {
    if (room.status !== RoomStatus.ACTIVE) return 'blocked';
    if (isStaff(user)) return 'direct';
    if (room.postingPolicy === PostingPolicy.STAFF_ONLY) return 'blocked';
    return room.reviewPolicy === 'approval' ? 'approval' : 'direct';
  }

  async policyHistory(roomId: string, user: GatewayUser) {
    this.requireStaff(user);
    return this.db.query(
      'SELECT * FROM room_policy_audits WHERE room_id = $1 ORDER BY created_at DESC LIMIT 50',
      [roomId],
    );
  }

  async updatePolicy(
    roomId: string,
    dto: UpdateRoomPolicyDto,
    user: GatewayUser,
  ) {
    const actor = authenticated(user);
    this.requireStaff(user);
    if (dto.reviewPolicy === undefined && dto.postingPolicy === undefined)
      throw new BadRequestException('No changes supplied');
    return this.db.transaction(async (m) => {
      const room = await m.findOne(Room, {
        where: { id: roomId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!room) throw new NotFoundException('Room not found');
      const before = {
        reviewPolicy: room.reviewPolicy,
        postingPolicy: room.postingPolicy,
      };
      if (dto.reviewPolicy !== undefined) room.reviewPolicy = dto.reviewPolicy;
      if (dto.postingPolicy !== undefined) room.postingPolicy = dto.postingPolicy;
      await m.query(
        'INSERT INTO room_policy_audits (room_id, actor_id, before, after) VALUES ($1,$2,$3,$4)',
        [roomId, actor, JSON.stringify(before), JSON.stringify(dto)],
      );
      return m.save(Room, room);
    });
  }

  binding(roomId: string) {
    return this.db.getRepository(RoomAcademicBinding).findOneBy({ roomId });
  }

  /**
   * Tìm canonical room cho một academic context.
   * Ưu tiên: course room (majorCourseId) → major room (majorId).
   * Trả về null nếu không tìm thấy room nào phù hợp.
   */
  async findCanonicalRoom(
    majorCourseId: string | null,
    majorId: string | null,
  ): Promise<Room | null> {
    const bindingRepo = this.db.getRepository(RoomAcademicBinding);
    const roomRepo = this.db.getRepository(Room);

    if (majorCourseId) {
      const binding = await bindingRepo
        .createQueryBuilder('b')
        .innerJoin(Room, 'room', 'room.id = b.roomId')
        .where('b.majorCourseId = :majorCourseId', { majorCourseId })
        .andWhere('room.roomType = :type', { type: RoomType.COURSE })
        .andWhere('room.status = :status', { status: RoomStatus.ACTIVE })
        .select('b.roomId', 'roomId')
        .getRawOne<{ roomId: string }>();
      if (binding) return roomRepo.findOneBy({ id: binding.roomId });
    }

    if (majorId) {
      const binding = await bindingRepo
        .createQueryBuilder('b')
        .innerJoin(Room, 'room', 'room.id = b.roomId')
        .where('b.majorId = :majorId', { majorId })
        .andWhere('room.roomType = :type', { type: RoomType.MAJOR })
        .andWhere('room.status = :status', { status: RoomStatus.ACTIVE })
        .select('b.roomId', 'roomId')
        .getRawOne<{ roomId: string }>();
      if (binding) return roomRepo.findOneBy({ id: binding.roomId });
    }

    return null;
  }
}
