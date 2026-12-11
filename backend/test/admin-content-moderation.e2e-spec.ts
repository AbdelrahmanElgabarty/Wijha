import { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { getConnectionToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { hashSync } from 'bcryptjs';
import { Connection, Types } from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { AccountStatus, ContentType, PostStatus, ReportStatus, Role } from '../src/common';
import { setupApp } from '../src/setup-app';
import { UPLOAD_OPTIONS } from '../src/uploads/upload-options';

jest.mock('dotenv', () => ({
  ...jest.requireActual<typeof import('dotenv')>('dotenv'),
  config: jest.fn(() => ({ parsed: {} })),
}));
jest.setTimeout(120000);

/**
 * GEN-10 on the real AppModule and a real (in-memory) MongoDB: an admin lists and resolves
 * reports (dismiss/hide/delete), and deletes content directly — admin-only, every action
 * audit-logged, hidden content stays visible only to its author and admins, resolving an
 * already-resolved report is rejected, REVIEW is honestly unsupported (501).
 */
describe('GEN-10 admin resolves reports: dismiss, hide, delete (actual AppModule)', () => {
  let app: INestApplication;
  let mongo: MongoMemoryReplSet;
  let root: string;
  let db: Connection;
  let sequence = 0;
  const password = 'OriginalPass1';
  const keys = ['MONGODB_URI', 'JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET', 'COOKIE_SECURE'];
  const previous = new Map(keys.map((key) => [key, process.env[key]]));
  const cookies = {} as Record<Role, string[]>;
  const http = () => request(app.getHttpServer());
  const jar = (res: request.Response): string[] =>
    ((res.headers['set-cookie'] as unknown as string[]) ?? []).map((c) => c.split(';')[0]);
  const login = (email: string, value: string) => http().post('/api/auth/login').send({ email, password: value });
  const email = () => `gen10-${++sequence}@example.test`;
  const admin = () => cookies[Role.ADMIN];
  const asUser = () => cookies[Role.USER];

  const insertUser = async (role: Role) => {
    const value = email();
    await db.collection('users').insertOne({
      name: 'Synthetic',
      email: value,
      passwordHash: hashSync(password, 4),
      role,
      status: AccountStatus.ACTIVE,
      preferredCurrency: 'USD',
      consentAcceptedAt: new Date(),
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    return value;
  };

  let authorId: Types.ObjectId;

  const insertPost = async (overrides: Record<string, unknown> = {}) => {
    const result = await db.collection('posts').insertOne({
      authorId,
      title: 'A post',
      body: 'Some body text.',
      tags: [],
      images: [],
      status: PostStatus.PUBLISHED,
      publishedAt: new Date(),
      isHidden: false,
      likeCount: 0,
      commentCount: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
      ...overrides,
    });
    return result.insertedId;
  };

  const insertHotel = async () => {
    const result = await db.collection('hotels').insertOne({
      name: `Hotel ${++sequence}`,
      nameKey: `hotel ${sequence}`,
      address: '1 Test Street',
      cityId: 'city-1',
      countryCode: 'EG',
      description: 'A hotel used for GEN-10 tests.',
      photos: [],
      starRating: 4,
      amenities: [],
      cancellationTiers: [],
      checkInTime: null,
      checkOutTime: null,
      averageRating: null,
      reviewCount: 0,
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    return result.insertedId;
  };

  const insertHotelReview = async (hotelId: Types.ObjectId, overrides: Record<string, unknown> = {}) => {
    const result = await db.collection('hotelReviews').insertOne({
      bookingId: new Types.ObjectId(),
      hotelId,
      authorId,
      rating: 5,
      comment: 'Great stay.',
      isHidden: false,
      createdAt: new Date(),
      updatedAt: new Date(),
      ...overrides,
    });
    return result.insertedId;
  };

  const insertReport = async (targetId: Types.ObjectId, overrides: Record<string, unknown> = {}) => {
    const result = await db.collection('reports').insertOne({
      reporterId: new Types.ObjectId(),
      targetType: ContentType.POST,
      targetId,
      reason: 'spam',
      status: ReportStatus.OPEN,
      createdAt: new Date(),
      updatedAt: new Date(),
      ...overrides,
    });
    return result.insertedId.toString();
  };

  beforeAll(async () => {
    root = await fs.mkdtemp(join(tmpdir(), 'gen10-app-'));
    mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    Object.assign(process.env, {
      MONGODB_URI: mongo.getUri(),
      JWT_ACCESS_SECRET: 'gen10-access-fixture-0123456789abcdef',
      JWT_REFRESH_SECRET: 'gen10-refresh-fixture-0123456789abcdef',
      COOKIE_SECURE: 'false',
    });
    const configure = ConfigModule.forRoot.bind(ConfigModule);
    const configSpy = jest
      .spyOn(ConfigModule, 'forRoot')
      .mockImplementation((options) => configure({ ...options, ignoreEnvFile: true }));
    try {
      const { AppModule } = await import('../src/app.module');
      const module = await Test.createTestingModule({ imports: [AppModule] })
        .overrideProvider(UPLOAD_OPTIONS)
        .useValue({ root, leaseMs: 60000, recoveryIntervalMs: 3600000, recoveryBatchSize: 50 })
        .compile();
      app = module.createNestApplication();
      app.useLogger(false);
      setupApp(app);
      await app.listen(0, '127.0.0.1');
    } finally {
      configSpy.mockRestore();
    }
    db = app.get<Connection>(getConnectionToken());
    await db.collection('users').createIndex({ email: 1 }, { unique: true });

    for (const role of [Role.ADMIN, Role.USER]) {
      const value = await insertUser(role);
      cookies[role] = jar(await login(value, password).expect(200));
    }
    const authorEmail = await insertUser(Role.USER);
    const authorDoc = await db.collection('users').findOne({ email: authorEmail });
    authorId = authorDoc!._id;
  });

  afterAll(async () => {
    await app?.close();
    await mongo?.stop();
    if (root) await fs.rm(root, { recursive: true, force: true });
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  // Isolation between tests: users/admin/author are shared (created once in beforeAll), but
  // content/reports/audit entries must not leak across tests that each assert on exact counts.
  beforeEach(async () => {
    await db.collection('posts').deleteMany({});
    await db.collection('comments').deleteMany({});
    await db.collection('hotels').deleteMany({});
    await db.collection('hotelReviews').deleteMany({});
    await db.collection('reports').deleteMany({});
    await db.collection('auditLogs').deleteMany({});
  });

  describe('admin only', () => {
    it('answers 401 to a guest and 403 to USER on every endpoint', async () => {
      const postId = await insertPost();
      const reportId = await insertReport(postId);

      await http().get('/api/admin/reports').expect(401);
      await http().get('/api/admin/reports').set('Cookie', asUser()).expect(403);

      await http().patch(`/api/admin/reports/${reportId}`).send({ resolution: 'DISMISS' }).expect(401);
      await http().patch(`/api/admin/reports/${reportId}`).set('Cookie', asUser()).send({ resolution: 'DISMISS' }).expect(403);

      await http().delete(`/api/admin/content/POST/${postId}`).expect(401);
      await http().delete(`/api/admin/content/POST/${postId}`).set('Cookie', asUser()).expect(403);

      await http().post(`/api/admin/content/POST/${postId}/hide`).expect(401);
      await http().post(`/api/admin/content/POST/${postId}/hide`).set('Cookie', asUser()).expect(403);
      expect((await db.collection('posts').findOne({ _id: postId }))!.isHidden).toBe(false);
    });
  });

  describe('GET /api/admin/reports', () => {
    it('lists only OPEN reports', async () => {
      const postId = await insertPost();
      const openId = await insertReport(postId);
      await insertReport(postId, { status: ReportStatus.DISMISSED });

      const res = await http().get('/api/admin/reports').set('Cookie', admin()).expect(200);

      expect(res.body.items.map((r: { id: string }) => r.id)).toEqual([openId]);
    });
  });

  describe('GET /api/admin/reports: content shown inline (final test B1)', () => {
    it('describes each reported item with its title or text, author, reporter and open-report count', async () => {
      const postId = await insertPost({ title: 'Cheap flights here', body: 'Click   my link\n now.' });
      const comment = await db.collection('comments').insertOne({
        postId, authorId, body: 'Rude words', isHidden: true, createdAt: new Date(), updatedAt: new Date(),
      });
      const hotelId = await insertHotel();
      const reviewId = await insertHotelReview(hotelId, { rating: 1, comment: 'Fake review' });
      const reporter = await db.collection('users').findOne({ role: Role.USER });
      await insertReport(postId, { reporterId: reporter!._id, createdAt: new Date('2026-12-01T10:00:00Z') });
      await insertReport(postId, { createdAt: new Date('2026-12-01T09:00:00Z') });
      await insertReport(comment.insertedId, { targetType: ContentType.COMMENT, createdAt: new Date('2026-12-01T08:00:00Z') });
      await insertReport(reviewId, { targetType: ContentType.REVIEW, createdAt: new Date('2026-12-01T07:00:00Z') });
      await insertReport(new Types.ObjectId(), { targetType: ContentType.ITINERARY, createdAt: new Date('2026-12-01T06:00:00Z') });

      const res = await http().get('/api/admin/reports').set('Cookie', admin()).expect(200);

      const rows = res.body.items as Array<{ targetType: string; target: Record<string, unknown> }>;
      expect(rows.map((row) => row.targetType)).toEqual(['POST', 'POST', 'COMMENT', 'REVIEW', 'ITINERARY']);
      expect(rows[0]).toMatchObject({
        reporterName: 'Synthetic',
        openReportsOnTarget: 2,
        target: { exists: true, isHidden: false, title: 'Cheap flights here', excerpt: 'Click my link now.', authorName: 'Synthetic', rating: null, pageId: String(postId) },
      });
      expect(rows[2].target).toMatchObject({ exists: true, isHidden: true, title: 'Cheap flights here', excerpt: 'Rude words', pageId: String(postId) });
      expect(rows[3].target).toMatchObject({ exists: true, rating: 1, excerpt: 'Fake review', pageId: String(hotelId) });
      expect(rows[3].target.title).toMatch(/^Hotel /);
      expect(rows[4]).toMatchObject({ openReportsOnTarget: 1, target: { exists: false, title: null, pageId: null } });
    });

    it('filters by type, and lists resolved reports (most recently resolved first) only when asked', async () => {
      const postId = await insertPost();
      const open = await insertReport(postId);
      await insertReport(postId, { targetType: ContentType.COMMENT, reporterId: new Types.ObjectId() });
      const older = await insertReport(postId, { status: ReportStatus.DISMISSED, reporterId: new Types.ObjectId(), updatedAt: new Date('2026-12-01T00:00:00Z') });
      const newer = await insertReport(postId, { status: ReportStatus.HIDDEN, reporterId: new Types.ObjectId(), updatedAt: new Date('2026-12-02T00:00:00Z') });

      const posts = await http().get('/api/admin/reports?targetType=POST').set('Cookie', admin()).expect(200);
      expect(posts.body.items.map((row: { id: string }) => row.id)).toEqual([open]);

      const resolved = await http().get('/api/admin/reports?state=RESOLVED').set('Cookie', admin()).expect(200);
      expect(resolved.body.items.map((row: { id: string }) => row.id)).toEqual([newer, older]);
      expect(resolved.body.items[0]).toMatchObject({ status: ReportStatus.HIDDEN, resolvedAt: '2026-12-02T00:00:00.000Z' });

      await http().get('/api/admin/reports?state=CLOSED').set('Cookie', admin()).expect(400);
      await http().get('/api/admin/reports?targetType=USER').set('Cookie', admin()).expect(400);
    });
  });

  describe('PATCH /api/admin/reports/:id', () => {
    it('dismisses a report, leaving the post untouched, and audit-logs it', async () => {
      const postId = await insertPost();
      const reportId = await insertReport(postId);

      const res = await http()
        .patch(`/api/admin/reports/${reportId}`)
        .set('Cookie', admin())
        .send({ resolution: 'DISMISS' })
        .expect(200);

      expect(res.body.status).toBe(ReportStatus.DISMISSED);
      const post = await db.collection('posts').findOne({ _id: postId });
      expect(post!.isHidden).toBe(false);
      const auditEntries = await db.collection('auditLogs').find({ action: 'REPORT_DISMISSED' }).toArray();
      expect(auditEntries).toHaveLength(1);
    });

    it('hides the reported post — gone from the public read, isHidden set in the database', async () => {
      const postId = await insertPost();
      const reportId = await insertReport(postId);

      await http().patch(`/api/admin/reports/${reportId}`).set('Cookie', admin()).send({ resolution: 'HIDE' }).expect(200);

      const post = await db.collection('posts').findOne({ _id: postId });
      expect(post!.isHidden).toBe(true);

      // GET /api/posts/:id is @Public() — JwtAuthGuard never populates request.user there
      // (a known, pre-existing limitation documented in this repo's own BLG-13 history), so it
      // cannot prove "the author/admin can still see it" through this route; that half of the
      // acceptance criterion is proven by the isHidden flag plus BlogService's own canView()
      // unit coverage instead. What this route CAN prove — the public is locked out — it does:
      await http().get(`/api/posts/${postId}`).set('Cookie', asUser()).expect(404);
      await http().get(`/api/posts/${postId}`).expect(404);

      const contentHidden = await db.collection('auditLogs').find({ action: 'CONTENT_HIDDEN' }).toArray();
      const reportHidden = await db.collection('auditLogs').find({ action: 'REPORT_RESOLVED_HIDDEN' }).toArray();
      expect(contentHidden).toHaveLength(1);
      expect(reportHidden).toHaveLength(1);
    });

    it('deletes the reported post and its comments', async () => {
      const postId = await insertPost();
      await db.collection('comments').insertOne({
        postId,
        authorId: new Types.ObjectId(),
        body: 'A comment',
        isHidden: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      const reportId = await insertReport(postId);

      await http().patch(`/api/admin/reports/${reportId}`).set('Cookie', admin()).send({ resolution: 'DELETE' }).expect(200);

      expect(await db.collection('posts').findOne({ _id: postId })).toBeNull();
      expect(await db.collection('comments').countDocuments({ postId })).toBe(0);
      const contentDeleted = await db.collection('auditLogs').find({ action: 'CONTENT_DELETED' }).toArray();
      const reportDeleted = await db.collection('auditLogs').find({ action: 'REPORT_RESOLVED_DELETED' }).toArray();
      expect(contentDeleted).toHaveLength(1);
      expect(reportDeleted).toHaveLength(1);
    });

    it('rejects resolving an already-resolved report with 409', async () => {
      const postId = await insertPost();
      const reportId = await insertReport(postId, { status: ReportStatus.DISMISSED });

      await http().patch(`/api/admin/reports/${reportId}`).set('Cookie', admin()).send({ resolution: 'DISMISS' }).expect(409);
    });

    it('answers 404 for an unknown report id', async () => {
      await http()
        .patch(`/api/admin/reports/${new Types.ObjectId()}`)
        .set('Cookie', admin())
        .send({ resolution: 'DISMISS' })
        .expect(404);
    });

    it('rejects an invalid resolution value with 400', async () => {
      const postId = await insertPost();
      const reportId = await insertReport(postId);
      await http().patch(`/api/admin/reports/${reportId}`).set('Cookie', admin()).send({ resolution: 'NOPE' }).expect(400);
    });

    it('hides a reported hotel review and excludes it from the recalculated rating', async () => {
      const hotelId = await insertHotel();
      await insertHotelReview(hotelId, { rating: 2 });
      const reviewId = await insertHotelReview(hotelId, { rating: 4 });
      const reportId = await insertReport(reviewId, { targetType: ContentType.REVIEW });

      await http().patch(`/api/admin/reports/${reportId}`).set('Cookie', admin()).send({ resolution: 'HIDE' }).expect(200);

      const review = await db.collection('hotelReviews').findOne({ _id: reviewId });
      expect(review!.isHidden).toBe(true);
      const hotel = await db.collection('hotels').findOne({ _id: hotelId });
      expect(hotel!.averageRating).toBe(2);
      expect(hotel!.reviewCount).toBe(1);
    });
  });

  describe('POST /api/admin/content/:type/:id/hide', () => {
    it('hides a post directly, with no report: gone from the public read and from the blog list, audit-logged', async () => {
      const postId = await insertPost();
      const otherId = await insertPost({ title: 'Still here' });
      const reportId = await insertReport(postId);

      await http().post(`/api/admin/content/POST/${postId}/hide`).set('Cookie', admin()).expect(204);

      expect((await db.collection('posts').findOne({ _id: postId }))!.isHidden).toBe(true);
      await http().get(`/api/posts/${postId}`).expect(404);
      await http().get(`/api/posts/${otherId}`).expect(200);
      const list = await http().get('/api/posts').expect(200);
      expect(list.body.items.map((row: { id: string }) => row.id)).toEqual([String(otherId)]);
      // A direct hide is not a report resolution: an open report on the same post stays open.
      expect((await db.collection('reports').findOne({ _id: new Types.ObjectId(reportId) }))!.status).toBe(ReportStatus.OPEN);
      const logged = await db.collection('auditLogs').find({}).toArray();
      expect(logged.map((entry) => [entry.action, entry.targetType, entry.targetId])).toEqual([
        ['CONTENT_HIDDEN', ContentType.POST, String(postId)],
      ]);
    });

    it('hides a comment: other users no longer get it, admins still do with isHidden true', async () => {
      const postId = await insertPost();
      const inserted = await db.collection('comments').insertOne({
        postId,
        authorId,
        body: 'A rude comment',
        isHidden: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      const commentId = inserted.insertedId;

      const before = await http().get(`/api/posts/${postId}/comments`).set('Cookie', asUser()).expect(200);
      expect(before.body.items).toEqual([expect.objectContaining({ id: String(commentId), isHidden: false })]);

      await http().post(`/api/admin/content/COMMENT/${commentId}/hide`).set('Cookie', admin()).expect(204);

      expect((await http().get(`/api/posts/${postId}/comments`).set('Cookie', asUser()).expect(200)).body.items).toEqual([]);
      const asAdmin = await http().get(`/api/posts/${postId}/comments`).set('Cookie', admin()).expect(200);
      expect(asAdmin.body.items).toEqual([expect.objectContaining({ id: String(commentId), isHidden: true })]);
    });

    it('hides a hotel review and recalculates the hotel rating without it', async () => {
      const hotelId = await insertHotel();
      await insertHotelReview(hotelId, { rating: 2 });
      const reviewId = await insertHotelReview(hotelId, { rating: 4 });

      await http().post(`/api/admin/content/REVIEW/${reviewId}/hide`).set('Cookie', admin()).expect(204);

      expect((await db.collection('hotelReviews').findOne({ _id: reviewId }))!.isHidden).toBe(true);
      const hotel = await db.collection('hotels').findOne({ _id: hotelId });
      expect(hotel!.averageRating).toBe(2);
      expect(hotel!.reviewCount).toBe(1);
    });

    it('hides an itinerary: flagged hidden, its public page answers 404, nothing is deleted', async () => {
      const itineraryId = new Types.ObjectId();
      await db.collection('itineraries').insertOne({ _id: itineraryId, authorId, title: 'Public trip', days: [], visibility: 'PUBLIC', isHidden: false });

      await http().post(`/api/admin/content/ITINERARY/${itineraryId}/hide`).set('Cookie', admin()).expect(204);

      const stored = await db.collection('itineraries').findOne({ _id: itineraryId });
      expect(stored).toMatchObject({ title: 'Public trip', isHidden: true });
      await http().get(`/api/itineraries/public/${itineraryId}`).expect(404);
      expect(await db.collection('auditLogs').countDocuments({ action: 'CONTENT_HIDDEN', targetId: String(itineraryId) })).toBe(1);
    });

    it('answers 404 for unknown content and 400 for an invalid type or id', async () => {
      await http().post(`/api/admin/content/POST/${new Types.ObjectId()}/hide`).set('Cookie', admin()).expect(404);
      await http().post(`/api/admin/content/NOPE/${new Types.ObjectId()}/hide`).set('Cookie', admin()).expect(400);
      await http().post('/api/admin/content/POST/not-an-id/hide').set('Cookie', admin()).expect(400);
      expect(await db.collection('auditLogs').countDocuments({})).toBe(0);
    });
  });

  describe('DELETE /api/admin/content/:type/:id', () => {
    it('deletes a post directly, independent of any report', async () => {
      const postId = await insertPost();
      await http().delete(`/api/admin/content/POST/${postId}`).set('Cookie', admin()).expect(204);
      expect(await db.collection('posts').findOne({ _id: postId })).toBeNull();
    });

    it('answers 404 for an unknown post', async () => {
      await http().delete(`/api/admin/content/POST/${new Types.ObjectId()}`).set('Cookie', admin()).expect(404);
    });

    it('deletes a hotel review directly and recalculates the hotel rating', async () => {
      const hotelId = await insertHotel();
      await insertHotelReview(hotelId, { rating: 2 });
      const reviewId = await insertHotelReview(hotelId, { rating: 4 });

      await http().delete(`/api/admin/content/REVIEW/${reviewId}`).set('Cookie', admin()).expect(204);

      expect(await db.collection('hotelReviews').findOne({ _id: reviewId })).toBeNull();
      const hotel = await db.collection('hotels').findOne({ _id: hotelId });
      expect(hotel!.averageRating).toBe(2);
      expect(hotel!.reviewCount).toBe(1);
    });

    it('deletes an itinerary together with its activities, budget entries, transport costs and linked bookings', async () => {
      const itineraryId = new Types.ObjectId();
      const otherItineraryId = new Types.ObjectId();
      await db.collection('itineraries').insertMany([
        { _id: itineraryId, authorId, title: 'Doomed', days: [], isHidden: false },
        { _id: otherItineraryId, authorId, title: 'Survivor', days: [], isHidden: false },
      ]);
      for (const collection of ['activities', 'budgets', 'transportCosts', 'itineraryBookings']) {
        await db.collection(collection).insertMany([{ itineraryId }, { itineraryId: otherItineraryId }]);
      }

      await http().delete(`/api/admin/content/ITINERARY/${itineraryId}`).set('Cookie', admin()).expect(204);

      expect(await db.collection('itineraries').findOne({ _id: itineraryId })).toBeNull();
      for (const collection of ['activities', 'budgets', 'transportCosts', 'itineraryBookings']) {
        expect(await db.collection(collection).countDocuments({ itineraryId })).toBe(0);
        expect(await db.collection(collection).countDocuments({ itineraryId: otherItineraryId })).toBe(1);
      }
      expect(await db.collection('itineraries').findOne({ _id: otherItineraryId })).not.toBeNull();
      const logged = await db.collection('auditLogs').findOne({ action: 'CONTENT_DELETED', targetId: String(itineraryId) });
      expect(logged).not.toBeNull();
    });

    it('answers 404 for an unknown itinerary', async () => {
      await http().delete(`/api/admin/content/ITINERARY/${new Types.ObjectId()}`).set('Cookie', admin()).expect(404);
    });

    it('answers 400 for an invalid content type', async () => {
      await http().delete(`/api/admin/content/NOPE/${new Types.ObjectId()}`).set('Cookie', admin()).expect(400);
    });
  });
});
