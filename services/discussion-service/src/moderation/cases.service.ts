import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  Brackets,
  DataSource,
  EntityManager,
  In,
  ObjectLiteral,
  SelectQueryBuilder,
  LessThan,
  MoreThan,
} from 'typeorm';
import {
  authenticated,
  lockPost,
  requireReadable,
  requireStaff,
} from '../common/content-policy';
import { GatewayUser } from '../common/decorators/current-user.decorator';
import { OutboxService } from '../events/outbox.service';
import { Discussion } from '../discussions/entities/discussion.entity';
import { ModerationCase } from './entities/moderation-case.entity';
import { AIModerationJob } from './entities/ai-moderation-job.entity';
import { ContentReport } from './entities/content-report.entity';
import { ModerationReview } from './entities/moderation-review.entity';
import { CaseListQueryDto, ReportDto } from './moderation.dto';
import { enqueueDiscussionAnalysis } from './enqueue-analysis';
import { analyzeWithStep7 } from './step7-client';
import {
  AiAnalysisResult,
  inferenceResults,
  recordInferenceRun,
} from './ai-inference-runs';
import { audit } from './moderation-cases';
import { latestPendingRevision } from '../discussions/revisions';
import {
  formatReportDetails,
  parseReportDetails,
  reportReasonPrefix,
} from './report-details';
import {
  moderationConfig,
  type ModerationConfig,
} from '../config/moderation.config';
import {
  ACTIVE_CASE_STATUSES,
  AiJobError,
  AiJobState,
  AiRecommendation,
  AuditAction,
  CaseStatus,
  ModerationDecision,
} from '../domain/moderation.constants';
import { isOneOf, valuesOf } from '../domain/enum.util';

const HOUR_MS = 3_600_000;
const AI_RESULT_STATUSES = ['completed', 'uncertain'];

@Injectable()
export class CasesService implements OnModuleInit, OnModuleDestroy {
  private timer?: ReturnType<typeof setInterval>;
  private busy = false;
  private readonly logger = new Logger(CasesService.name);

  constructor(
    private readonly db: DataSource,
    private readonly env: ConfigService,
    private readonly outbox: OutboxService,
    @Inject(moderationConfig.KEY) private readonly config: ModerationConfig,
  ) {}

  onModuleInit() {
    this.timer = setInterval(() => {
      void this.tick().catch(() =>
        this.logger.error(
          JSON.stringify({ event: 'ai.worker.error', code: 'DATABASE_ERROR' }),
        ),
      );
    }, this.config.workerIntervalMs);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async report(user: GatewayUser, dto: ReportDto) {
    const actor = authenticated(user);
    return this.db.transaction(async (m) => {
      // Khóa bài viết tuần tự hóa việc tạo hồ sơ và bộ đếm báo cáo của cùng một nội dung.
      const post = await lockPost(m, dto.entityId, false);
      requireReadable(post, user);
      if (post.pendingRevision)
        throw new ConflictException(
          'A revision is awaiting review; reload after moderation',
        );
      if (post.contentVersion !== dto.contentVersion)
        throw new ConflictException('Content changed; reload before reviewing');
      if (
        await m.existsBy(ContentReport, {
          entityId: post.id,
          reporterId: actor,
          contentVersion: dto.contentVersion,
        })
      )
        return { accepted: true };
      const recent = await m.countBy(ContentReport, {
        reporterId: actor,
        createdAt: MoreThan(new Date(Date.now() - HOUR_MS)),
      });
      if (recent >= this.config.reportsPerHour)
        throw new BadRequestException('Report limit reached');

      const item =
        (await m.findOne(ModerationCase, {
          where: {
            discussionId: post.id,
            contentVersion: dto.contentVersion,
            status: In([...ACTIVE_CASE_STATUSES]),
          },
          lock: { mode: 'pessimistic_write' },
        })) ??
        (await enqueueDiscussionAnalysis(m, post, this.config.policyVersion));
      await m.insert(ContentReport, {
        entityId: post.id,
        reporterId: actor,
        contentVersion: dto.contentVersion,
        details: formatReportDetails(dto.reasonCode, dto.details),
        moderationCaseId: item.id,
      });
      await m.increment(ModerationCase, { id: item.id }, 'reportCount', 1);
      await audit(m, {
        moderationCaseId: item.id,
        entityId: post.id,
        actorId: actor,
        action: AuditAction.REPORT_CREATED,
      });
      await this.outbox.event(m, 'content.reported', { caseId: item.id });
      return { accepted: true };
    });
  }

  async list(user: GatewayUser, query: CaseListQueryDto) {
    requireStaff(user);
    const size = this.config.pageSize;
    const qb = this.db
      .getRepository(ModerationCase)
      .createQueryBuilder('c')
      .innerJoinAndSelect('c.discussion', 'p')
      .withDeleted()
      .andWhere(
        new Brackets((w) =>
          w
            .where('p.deletedAt IS NULL')
            .orWhere(
              new Brackets((x) =>
                x
                  .where('c.status = :resolved')
                  .andWhere(
                    (sub: SelectQueryBuilder<ObjectLiteral>) =>
                      `EXISTS ${sub
                        .subQuery()
                        .select('1')
                        .from(ModerationReview, 'r')
                        .where('r.entityId = c.entityId')
                        .andWhere('r.decision = :deleted')
                        .getQuery()}`,
                  ),
              ),
            ),
        ),
        { resolved: CaseStatus.RESOLVED, deleted: ModerationDecision.DELETE },
      );
    if (query.caseId) {
      qb.andWhere('c.id = :caseId', { caseId: query.caseId });
    } else {
      qb.andWhere('c.status = :status', { status: query.status })
        // Hồ sơ chỉ do AI mở cho phiên bản cũ không còn ý nghĩa với kiểm duyệt viên.
        .andWhere(
          '(c.reportCount > 0 OR c.status = :resolved OR c.contentVersion = p.contentVersion)',
        );
      if (query.discussionRoomId)
        qb.andWhere('p.discussionRoomId = :roomId', {
          roomId: query.discussionRoomId,
        });
      if (query.reason)
        qb.andWhere(
          (sub: SelectQueryBuilder<ObjectLiteral>) =>
            `EXISTS ${sub
              .subQuery()
              .select('1')
              .from(ContentReport, 'cr')
              .where('cr.moderationCaseId = c.id')
              .andWhere('cr.details LIKE :reason')
              .getQuery()}`,
          { reason: reportReasonPrefix(query.reason) },
        );
    }
    const cases = await qb
      .orderBy('c.createdAt', 'ASC')
      .addOrderBy('c.id', 'ASC')
      .skip(query.caseId ? 0 : (query.page - 1) * size)
      .take(size)
      .getMany();
    return this.present(this.db.manager, cases);
  }

  private async present(m: EntityManager, cases: ModerationCase[]) {
    const ids = cases.map((c) => c.id);
    if (!ids.length) return [];
    const [jobs, reports, reviews] = await Promise.all([
      m.find(AIModerationJob, {
        where: { moderationCaseId: In(ids) },
        order: { createdAt: 'DESC' },
      }),
      m.find(ContentReport, {
        where: { moderationCaseId: In(ids) },
        order: { createdAt: 'DESC', id: 'DESC' },
      }),
      m.find(ModerationReview, {
        where: { moderationCaseId: In(ids) },
        order: { createdAt: 'DESC' },
      }),
    ]);
    const raw = await inferenceResults(
      m,
      jobs.map((j) => j.id),
    );
    const drafts = new Map(
      await Promise.all(
        cases
          .filter((c) => c.discussion!.pendingRevision)
          .map(
            async (c) =>
              [
                c.discussionId,
                await latestPendingRevision(m, c.discussionId),
              ] as const,
          ),
      ),
    );
    return cases.map(({ discussion: post, ...item }) => {
      const job = jobs.find((j) => j.moderationCaseId === item.id);
      const review = reviews.find((r) => r.moderationCaseId === item.id);
      return {
        ...item,
        post: {
          title: post!.title,
          content: post!.content,
          moderationStatus: post!.moderationStatus,
          pendingRevision: post!.pendingRevision,
          currentVersion: post!.contentVersion,
          deleted: post!.deletedAt !== null,
          /** Bản sửa chờ duyệt (kiểm duyệt viên đối chiếu nội dung này khi ra quyết định). */
          draft: drafts.get(item.discussionId)
            ? {
                title: drafts.get(item.discussionId)!.title,
                content: drafts.get(item.discussionId)!.content,
              }
            : null,
        },
        ai: job
          ? {
              state: job.state,
              result: job.result,
              errorCode: job.errorCode,
              analyzedTitle: job.title,
              analyzedContent: job.content,
              step7: raw.get(job.id)?.step7 ?? null,
              categories: raw.get(job.id)?.categories ?? [],
            }
          : null,
        reports: reports
          .filter((r) => r.moderationCaseId === item.id)
          .map((r) => ({
            ...parseReportDetails(r.details),
            createdAt: r.createdAt,
          })),
        resolution: review
          ? { decision: review.decision, note: review.note }
          : null,
      };
    });
  }

  async claim(user: GatewayUser, id: string) {
    requireStaff(user);
    return this.db.transaction(async (m) => {
      const item = await m
        .createQueryBuilder(ModerationCase, 'c')
        .innerJoin('c.discussion', 'p')
        .where('c.id = :id', { id })
        .andWhere('c.status = :open', { open: CaseStatus.OPEN })
        .setLock('pessimistic_write', undefined, ['c'])
        .getOne();
      if (!item) throw new ConflictException('Case unavailable');
      await m.update(
        ModerationCase,
        { id },
        {
          status: CaseStatus.CLAIMED,
          assignedTo: user.id!,
          claimedAt: new Date(),
        },
      );
      await audit(m, {
        moderationCaseId: id,
        entityId: item.entityId,
        actorId: user.id!,
        action: AuditAction.CASE_CLAIMED,
      });
      return { claimed: true };
    });
  }

  private async analyze(job: AIModerationJob): Promise<AiAnalysisResult> {
    const { step7Url, step7MaxChars, aiServiceUrl, aiTimeoutMs } = this.config;
    if (step7Url) {
      const chars = Array.from(job.content);
      const content =
        chars.length > step7MaxChars
          ? chars.slice(0, step7MaxChars).join('')
          : job.content;
      return analyzeWithStep7(step7Url, job.title, content, job.policyVersion);
    }
    const response = await fetch(`${aiServiceUrl}/internal/ai/moderate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Internal-Token': this.env.get('INTERNAL_SERVICE_TOKEN', ''),
      },
      body: JSON.stringify({
        title: job.title,
        content: job.content,
        policyVersion: job.policyVersion,
      }),
      signal: AbortSignal.timeout(aiTimeoutMs),
    });
    if (!response.ok) throw new Error(AiJobError.AI_UNAVAILABLE);
    return (await response.json()) as AiAnalysisResult;
  }

  /** Tác vụ vẫn còn ý nghĩa: hồ sơ còn mở và bài viết chưa đổi phiên bản hay bị xóa. */
  private async isCurrent(m: EntityManager, job: AIModerationJob) {
    return m
      .createQueryBuilder(ModerationCase, 'c')
      .innerJoin(
        Discussion,
        'p',
        'p.id = c.discussionId AND p.deletedAt IS NULL',
      )
      .where('c.id = :id', { id: job.moderationCaseId })
      .andWhere('c.status IN (:...active)', { active: ACTIVE_CASE_STATUSES })
      .andWhere('p.contentVersion = :version', { version: job.contentVersion })
      .getExists();
  }

  /** Nhận một tác vụ đến hạn (hoặc hết hạn thuê) với SKIP LOCKED để nhiều worker chạy song song. */
  private claimJob() {
    const { leaseSeconds } = this.config;
    return this.db.transaction(async (m) => {
      const job = await m
        .createQueryBuilder(AIModerationJob, 'j')
        .where(
          new Brackets((w) =>
            w
              .where('j.state = :pending AND j.availableAt <= now()', {
                pending: AiJobState.PENDING,
              })
              .orWhere('j.state = :processing AND j.leaseUntil < now()', {
                processing: AiJobState.PROCESSING,
              }),
          ),
        )
        .orderBy('j.createdAt', 'ASC')
        .setLock('pessimistic_write')
        .setOnLocked('skip_locked')
        .getOne();
      if (!job) return null;
      job.state = AiJobState.PROCESSING;
      job.attemps += 1;
      job.leaseUntil = new Date(Date.now() + leaseSeconds * 1000);
      await m.save(job);
      return job;
    });
  }

  /** Cập nhật có điều kiện theo số lần thử, để kết quả của lần thuê cũ không ghi đè lần thuê mới. */
  private finish(
    m: EntityManager,
    job: AIModerationJob,
    changes: Partial<AIModerationJob>,
  ) {
    return m.update(
      AIModerationJob,
      { id: job.id, attemps: job.attemps },
      { leaseUntil: null, ...changes },
    );
  }

  private async tick() {
    if (this.busy) return;
    this.busy = true;
    try {
      const { maxAttempts, retryDelaySeconds } = this.config;
      await this.db.getRepository(AIModerationJob).update(
        {
          state: AiJobState.PROCESSING,
          leaseUntil: LessThan(new Date()),
          attemps: MoreThan(maxAttempts - 1),
        },
        { state: AiJobState.FAILED, errorCode: AiJobError.LEASE_EXHAUSTED },
      );
      const job = await this.claimJob();
      if (!job) return;
      const startedAt = Date.now();
      const stale = {
        state: AiJobState.FAILED,
        errorCode: AiJobError.STALE,
      } as const;
      let code: AiJobError = AiJobError.AI_UNAVAILABLE;
      try {
        if (!(await this.isCurrent(this.db.manager, job))) {
          await this.finish(this.db.manager, job, stale);
          return;
        }
        const result = await this.analyze(job);
        if (
          !AI_RESULT_STATUSES.includes(result?.status) ||
          !isOneOf(valuesOf(AiRecommendation), result.recommendedAction) ||
          !Array.isArray(result.categories)
        ) {
          code = AiJobError.INVALID_RESULT;
          throw new Error(code);
        }
        await this.db.transaction(async (m) => {
          if (!(await this.isCurrent(m, job)))
            return this.finish(m, job, stale);
          const updated = await this.finish(m, job, {
            state: AiJobState.SUCCEEDED,
            result: result.recommendedAction,
            errorCode: null,
          });
          if (!updated.affected) return;
          const { discussionId } = await m.findOneByOrFail(ModerationCase, {
            id: job.moderationCaseId,
          });
          await recordInferenceRun(m, job, discussionId, result);
        });
        this.logger.log(
          JSON.stringify({
            event: 'ai.job.finished',
            jobId: job.id,
            attempt: job.attemps,
            durationMs: Date.now() - startedAt,
          }),
        );
      } catch {
        this.logger.warn(
          JSON.stringify({
            event: 'ai.job.failed',
            jobId: job.id,
            attempt: job.attemps,
            durationMs: Date.now() - startedAt,
            code,
          }),
        );
        await this.finish(this.db.manager, job, {
          state:
            job.attemps >= maxAttempts ? AiJobState.FAILED : AiJobState.PENDING,
          availableAt: new Date(Date.now() + retryDelaySeconds * 1000),
          errorCode: code,
        });
      }
    } finally {
      this.busy = false;
    }
  }
}
