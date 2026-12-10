import { ConflictException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { AuthenticatedUser, Visibility } from '../common';
import { ActivitiesService } from './activities.service';
import { BudgetsService } from './budgets.service';
import { ItineraryResponseDto } from './dto/itinerary-response.dto';
import { ItinerariesPublicService } from './itineraries-public.service';
import { ItinerariesService } from './itineraries.service';
import { Itinerary, ItineraryLean } from './schemas/itinerary.schema';
import { TransportCostsService } from './transport-costs.service';

/** ITN-21: a registered user copies a public itinerary into a private one of their own. */
@Injectable()
export class ItineraryCloneService {
  /** m6: the "user|itinerary" pairs whose clone is being made right now (this server instance). */
  private readonly inFlight = new Set<string>();

  constructor(
    @InjectModel(Itinerary.name) private readonly model: Model<Itinerary>,
    private readonly publicItineraries: ItinerariesPublicService,
    private readonly itineraries: ItinerariesService,
    private readonly activities: ActivitiesService,
    private readonly transportCosts: TransportCostsService,
    private readonly budgets: BudgetsService,
  ) {}

  /**
   * ITN-21: a registered user copies a public itinerary into a new one of their own. The copy is PRIVATE, belongs to
   * the caller and has its own id, its own days (new ids) and its own activities, transport costs and daily budget
   * entries, so editing or deleting either one never touches the other. It carries the credit (`clonedFrom`): the
   * original itinerary and its author's name, as they were at that moment. Images of activities are not copied (see
   * ActivitiesService.copyForClone).
   *
   * Only what the public view shows can be cloned: anything else (private, hidden by an admin, author deactivated,
   * unknown id) answers 404, like the view. The author may copy their own public itinerary too.
   *
   * The copy is made in steps, not in one transaction: the new itinerary first, then its rows. If copying the rows
   * fails, the new itinerary and whatever was copied are removed again, so a failed clone leaves nothing behind.
   */
  async clone(
    user: AuthenticatedUser,
    id: string,
  ): Promise<ItineraryResponseDto> {
    // m6: a double click sends two requests at once; the second one must not make a second copy. Per server instance
    // (the API runs as one), which is enough for that case; cloning the same trip again later still works.
    const key = `${user.userId}|${id}`;
    if (this.inFlight.has(key)) {
      throw new ConflictException('A copy of this itinerary is already being made. Check your itineraries in a moment.');
    }
    this.inFlight.add(key);
    try {
      return await this.copy(user, id);
    } finally {
      this.inFlight.delete(key);
    }
  }

  private async copy(user: AuthenticatedUser, id: string): Promise<ItineraryResponseDto> {
    const { itinerary: source, author } =
      await this.publicItineraries.loadPublic(id);
    const ownerId = new Types.ObjectId(user.userId);

    // Each embedded day gets a new id; the rows that hang on a day are moved onto the matching new day.
    const dayIds = new Map(
      (source.days ?? []).map((day) => [
        day._id.toString(),
        new Types.ObjectId(),
      ]),
    );
    const created = await this.model.create({
      authorId: ownerId,
      title: source.title,
      countryCodes: source.countryCodes,
      startDate: source.startDate,
      visibility: Visibility.PRIVATE,
      days: (source.days ?? []).map((day) => ({
        _id: dayIds.get(day._id.toString()),
        cityId: day.cityId,
        notes: day.notes,
      })),
      clonedFrom: {
        itineraryId: source._id,
        authorId: source.authorId,
        authorName: author.name,
      },
    });

    // Wait for ALL three copies to finish, even when one fails: with Promise.all the clean-up below could run while
    // another copy is still inserting, and those rows would be left behind with no itinerary.
    const copies = await Promise.allSettled([
      this.activities.copyForClone(source._id, created._id, ownerId, dayIds),
      this.transportCosts.copyForClone(
        source._id,
        created._id,
        ownerId,
        dayIds,
      ),
      this.budgets.copyForClone(source._id, created._id, ownerId, dayIds),
    ]);
    const failed = copies.find((copy) => copy.status === 'rejected');
    if (failed) {
      await Promise.allSettled([
        this.activities.removeForItinerary(created._id),
        this.transportCosts.removeForItinerary(created._id),
        this.budgets.removeForItinerary(created._id),
        this.model.deleteOne({ _id: created._id }).exec(),
      ]);
      throw failed.reason;
    }
    return this.itineraries.withActivities(created.toObject<ItineraryLean>());
  }
}
