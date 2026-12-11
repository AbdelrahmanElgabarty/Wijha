import {
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  AuthenticatedUser,
  paginate,
  PaginatedResponse,
  PaginationDto,
  Role,
} from '../common';
import { AuditLogInput, prepareAuditInput } from './audit-input';
import {
  AuditLogResponseDto,
  toAuditLogResponse,
} from './dto/audit-log-response.dto';
import { AuditLog } from './schemas/audit-log.schema';

@Injectable()
export class AuditService {
  constructor(
    @InjectModel(AuditLog.name) private readonly records: Model<AuditLog>,
  ) {}

  async log(input: AuditLogInput): Promise<void> {
    const record = prepareAuditInput(input);
    try {
      await this.records.create(record);
    } catch {
      // No raw driver error/cause: the global filter logs 500 stacks.
      throw new InternalServerErrorException(
        'Audit record could not be persisted',
      );
    }
  }

  async list(
    user: AuthenticatedUser,
    pagination: PaginationDto,
  ): Promise<PaginatedResponse<AuditLogResponseDto>> {
    if (!user?.userId)
      throw new UnauthorizedException('Authentication required');
    if (user.role !== Role.ADMIN)
      throw new ForbiddenException('Administrator role required');
    try {
      const page = await paginate(this.records, {}, pagination, {
        sort: { createdAt: -1, _id: -1 },
        projection: 'actorId action targetType targetId details createdAt',
        map: toAuditLogResponse,
      });
      await this.addNames(page.items);
      return page;
    } catch {
      throw new InternalServerErrorException(
        'Audit records could not be retrieved',
      );
    }
  }

  /**
   * Final test B1/B11: the audit list showed raw database ids. Adds the actor's name and email and a readable target
   * name, read in one query per collection for the whole page. Read-only and best effort: a collection that cannot
   * be read, or a target deleted since, simply leaves the name out and the id still shows.
   */
  private async addNames(items: AuditLogResponseDto[]): Promise<void> {
    const ids = (values: string[]) => [...new Set(values)].filter((id) => Types.ObjectId.isValid(id) && /^[a-f0-9]{24}$/i.test(id));
    const lookup = async (
      model: string,
      wanted: string[],
      fields: string,
      label: (doc: Record<string, unknown>) => string | undefined,
    ): Promise<Map<string, string | undefined> & { docs?: Map<string, Record<string, unknown>> }> => {
      const result = new Map<string, string | undefined>() as Map<string, string | undefined> & { docs?: Map<string, Record<string, unknown>> };
      result.docs = new Map();
      const list = ids(wanted);
      if (list.length === 0) return result;
      try {
        const docs = await this.records.db
          .model(model)
          .find({ _id: { $in: list } })
          .select(fields)
          .lean<Record<string, unknown>[]>()
          .exec();
        for (const doc of docs) {
          const id = String(doc._id);
          result.set(id, label(doc));
          result.docs!.set(id, doc);
        }
      } catch {
        // Unknown model or read failure: no names, the ids stay.
      }
      return result;
    };
    const short = (text: unknown) => {
      const value = typeof text === 'string' ? text.trim().replace(/\s+/g, ' ') : '';
      return value ? `"${value.length > 60 ? `${value.slice(0, 57)}…` : value}"` : undefined;
    };
    const person = (doc: Record<string, unknown>) =>
      [doc.name, doc.email ? `(${String(doc.email)})` : ''].filter(Boolean).join(' ') || undefined;
    const byType = (type: string) => items.filter((item) => item.targetType.toUpperCase() === type).map((item) => item.targetId);

    const users = await lookup('User', [...items.map((item) => item.actorId), ...byType('USER')], 'name email', person);
    const targets: Record<string, Map<string, string | undefined>> = {
      USER: users,
      HOTEL: await lookup('Hotel', byType('HOTEL'), 'name', (doc) => (doc.name ? String(doc.name) : undefined)),
      AIRLINE: await lookup('Airline', byType('AIRLINE'), 'name code', (doc) =>
        doc.name ? `${String(doc.name)}${doc.code ? ` (${String(doc.code)})` : ''}` : undefined,
      ),
      POST: await lookup('Post', byType('POST'), 'title', (doc) => short(doc.title)),
      COMMENT: await lookup('Comment', byType('COMMENT'), 'body', (doc) => short(doc.body)),
      REVIEW: await lookup('HotelReview', byType('REVIEW'), 'comment', (doc) => short(doc.comment)),
      ITINERARY: await lookup('Itinerary', byType('ITINERARY'), 'title', (doc) => short(doc.title)),
    };
    for (const item of items) {
      const actor = users.docs?.get(item.actorId);
      if (actor?.name) item.actorName = String(actor.name);
      if (actor?.email) item.actorEmail = String(actor.email);
      const label = targets[item.targetType.toUpperCase()]?.get(item.targetId);
      if (label) item.targetLabel = label;
    }
  }
}
