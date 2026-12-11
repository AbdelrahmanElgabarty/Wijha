import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { FilterQuery, Model, Types } from 'mongoose';
import { AuthenticatedUser, ContentType, PaginatedResponse, ReportStatus, Role, paginate } from '../common';
import { AuditService } from '../audit/audit.service';
import { Report } from '../reports/schemas/report.schema';
import { AdminContentService } from './admin-content.service';
import { ListReportsQueryDto } from './dto/list-reports-query.dto';
import { ReportRowDto, ReportTargetDto, toReportRow } from './dto/report-row.dto';
import { ReportResolution, ResolveReportDto } from './dto/resolve-report.dto';

const RESOLUTION_TO_STATUS: Record<ReportResolution, ReportStatus> = {
  [ReportResolution.DISMISS]: ReportStatus.DISMISSED,
  [ReportResolution.HIDE]: ReportStatus.HIDDEN,
  [ReportResolution.DELETE]: ReportStatus.DELETED,
};

/**
 * GEN-10: the admin side of GEN-09's reports. Reuses the `Report` schema class directly (same
 * pattern `ReportsModule` itself already uses for `Post`/`Itinerary` read-only lookups) rather than
 * editing `reports/` files, which aren't mine.
 */
@Injectable()
export class ReportsAdminService {
  constructor(
    @InjectModel(Report.name) private readonly reports: Model<Report>,
    private readonly content: AdminContentService,
    private readonly audit: AuditService,
  ) {}

  /**
   * Open reports, newest first (the `{status, createdAt}` index), or resolved ones, most recently resolved first;
   * optionally of one content type. Final test B1: each row also carries the reporter's name, the reported content
   * itself (title or excerpt, author, hidden or deleted) and how many open reports that content has, so the admin can
   * judge and act on one screen instead of copying database ids around.
   */
  async list(actor: AuthenticatedUser, query: ListReportsQueryDto): Promise<PaginatedResponse<ReportRowDto>> {
    this.assertAdmin(actor);
    const resolved = query.state === 'RESOLVED';
    const filter: FilterQuery<Report> = resolved
      ? { status: { $in: [ReportStatus.DISMISSED, ReportStatus.HIDDEN, ReportStatus.DELETED] } }
      : { status: ReportStatus.OPEN };
    if (query.targetType) filter.targetType = query.targetType;
    const page = await paginate(this.reports, filter, query, {
      sort: resolved ? { updatedAt: -1, _id: -1 } : { createdAt: -1, _id: -1 },
      projection: 'reporterId targetType targetId reason status createdAt updatedAt',
      map: toReportRow,
    });
    await this.describe(page.items);
    return page;
  }

  /** One query per collection for the whole page. Read-only: content deleted since shows as `exists: false`. */
  private async describe(rows: ReportRowDto[]): Promise<void> {
    if (rows.length === 0) return;
    const db = this.reports.db;
    const read = async (model: string, ids: string[], fields: string) => {
      const wanted = [...new Set(ids)].filter((id) => Types.ObjectId.isValid(id));
      if (wanted.length === 0) return new Map<string, Record<string, unknown>>();
      const docs = await db.model(model).find({ _id: { $in: wanted } }).select(fields).lean<Record<string, unknown>[]>().exec();
      return new Map(docs.map((doc) => [String(doc._id), doc]));
    };
    const idsOf = (type: ContentType) => rows.filter((row) => row.targetType === type).map((row) => row.targetId);

    const posts = await read('Post', idsOf(ContentType.POST), 'title body authorId isHidden');
    const comments = await read('Comment', idsOf(ContentType.COMMENT), 'postId body authorId isHidden');
    const reviews = await read('HotelReview', idsOf(ContentType.REVIEW), 'hotelId comment rating authorId isHidden');
    const itineraries = await read('Itinerary', idsOf(ContentType.ITINERARY), 'title authorId isHidden');
    const commentPosts = await read('Post', [...comments.values()].map((doc) => String(doc.postId)), 'title');
    const hotels = await read('Hotel', [...reviews.values()].map((doc) => String(doc.hotelId)), 'name');
    const authorIds = [...posts.values(), ...comments.values(), ...reviews.values(), ...itineraries.values()].map((doc) => String(doc.authorId));
    const users = await read('User', [...rows.map((row) => row.reporterId), ...authorIds], 'name');

    const nameOf = (id: unknown) => {
      const name = users.get(String(id))?.name;
      return typeof name === 'string' ? name : null;
    };
    const text = (value: unknown) => {
      const clean = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
      if (!clean) return null;
      return clean.length > 300 ? `${clean.slice(0, 299)}…` : clean;
    };
    const str = (value: unknown) => (typeof value === 'string' ? value : null);

    const target = (row: ReportRowDto): ReportTargetDto => {
      const gone: ReportTargetDto = { exists: false, isHidden: false, title: null, excerpt: null, rating: null, authorName: null, pageId: null };
      const base = (doc: Record<string, unknown>) => ({ exists: true, isHidden: doc.isHidden === true, authorName: nameOf(doc.authorId), rating: null });
      switch (row.targetType) {
        case ContentType.POST: {
          const doc = posts.get(row.targetId);
          return doc ? { ...base(doc), title: str(doc.title), excerpt: text(doc.body), pageId: row.targetId } : gone;
        }
        case ContentType.COMMENT: {
          const doc = comments.get(row.targetId);
          if (!doc) return gone;
          const postId = String(doc.postId);
          return { ...base(doc), title: str(commentPosts.get(postId)?.title), excerpt: text(doc.body), pageId: postId };
        }
        case ContentType.REVIEW: {
          const doc = reviews.get(row.targetId);
          if (!doc) return gone;
          const hotelId = String(doc.hotelId);
          return {
            ...base(doc),
            title: str(hotels.get(hotelId)?.name),
            excerpt: text(doc.comment),
            rating: typeof doc.rating === 'number' ? doc.rating : null,
            pageId: hotelId,
          };
        }
        case ContentType.ITINERARY: {
          const doc = itineraries.get(row.targetId);
          return doc ? { ...base(doc), title: str(doc.title), excerpt: null, pageId: row.targetId } : gone;
        }
        default:
          return gone;
      }
    };

    const open = await this.reports
      .aggregate<{ _id: { type: ContentType; id: Types.ObjectId }; count: number }>([
        {
          $match: {
            status: ReportStatus.OPEN,
            targetId: { $in: [...new Set(rows.map((row) => row.targetId))].map((id) => new Types.ObjectId(id)) },
          },
        },
        { $group: { _id: { type: '$targetType', id: '$targetId' }, count: { $sum: 1 } } },
      ])
      .exec();
    const openCount = new Map(open.map((entry) => [`${entry._id.type}:${String(entry._id.id)}`, entry.count]));

    for (const row of rows) {
      row.reporterName = nameOf(row.reporterId);
      row.target = target(row);
      row.openReportsOnTarget = openCount.get(`${row.targetType}:${row.targetId}`) ?? 0;
    }
  }

  /**
   * Atomically claims the report (filtered on `status: OPEN`, so two concurrent resolutions of the
   * same report cannot both succeed — the loser gets 409, satisfying "resolving an already-resolved
   * report is rejected" without a read-then-write race), then applies the resolution to the content.
   *
   * If the content step fails (other than the content already being gone) the report is put back to OPEN and the
   * error is rethrown, so the admin can retry. The two writes are still not one transaction across the
   * `reports`/`posts`/`comments`/`itineraries` collections (no cross-module transaction is used for
   * this anywhere in this codebase either — `BlogService.deletePostAndDependents` documents the same
   * limitation for its own single-module cascade). A crash between the two writes can still leave a report resolved with live content.
   */
  async resolve(actor: AuthenticatedUser, id: string, dto: ResolveReportDto): Promise<ReportRowDto> {
    this.assertAdmin(actor);

    const newStatus = RESOLUTION_TO_STATUS[dto.resolution];
    const report = await this.reports
      .findOneAndUpdate({ _id: id, status: ReportStatus.OPEN }, { status: newStatus })
      .lean();

    if (!report) {
      const exists = await this.reports.exists({ _id: id }).exec();
      if (!exists) throw new NotFoundException('Report not found');
      throw new ConflictException('Report is already resolved');
    }

    try {
      if (dto.resolution === ReportResolution.HIDE) {
        await this.content.hide(actor, report.targetType, String(report.targetId));
      } else if (dto.resolution === ReportResolution.DELETE) {
        await this.content.delete(actor, report.targetType, String(report.targetId));
      }
    } catch (error) {
      // Content already gone (the author deleted it): there is nothing left to hide or delete, so the report stays resolved.
      if (!(error instanceof NotFoundException)) {
        // Any other failure: give the report back so the admin can retry; never leave it resolved with live content.
        await this.reports.updateOne({ _id: id, status: newStatus }, { status: ReportStatus.OPEN }).exec();
        throw error;
      }
    }

    await this.audit.log({
      actorId: actor.userId,
      action:
        dto.resolution === ReportResolution.DISMISS
          ? 'REPORT_DISMISSED'
          : dto.resolution === ReportResolution.HIDE
            ? 'REPORT_RESOLVED_HIDDEN'
            : 'REPORT_RESOLVED_DELETED',
      targetType: report.targetType,
      targetId: String(report.targetId),
      details: { reportId: id, resolution: dto.resolution },
    });

    return toReportRow({ ...report, status: newStatus, updatedAt: new Date() });
  }

  private assertAdmin(actor: AuthenticatedUser): void {
    if (actor.role !== Role.ADMIN) throw new ForbiddenException('Administrator role required');
  }
}
