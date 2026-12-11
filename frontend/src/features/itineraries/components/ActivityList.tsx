'use client';

import { useFriendlyError } from '@/lib/useFriendlyError';
import { useTranslations } from 'next-intl';
import Image from 'next/image';
import { useState } from 'react';
import { removeImage, uploadImage } from '@/api/uploads';
import { useConfirm } from '@/components/ConfirmProvider';
import { ImageUploader, type ImageReference } from '@/components/ImageUploader';
import { useToast } from '@/components/ToastProvider';
import { ApiError } from '@/lib/api';
import { formatMoney } from '@/lib/formatMoney';
import {
  activityDeletionMessage,
  centsToInput,
  EMPTY_ACTIVITY,
  toCreateBody,
  toUpdateBody,
  type ActivityFormValues,
} from '../activityForm';
import { addActivity, deleteActivity, updateActivity, type Activity, type ItineraryDay } from '../api';
import { ActivityForm } from './ActivityForm';

export const addActivityButtonId = (dayId: string) => `day-${dayId}-add-activity`;
export const editActivityButtonId = (activityId: string) => `activity-${activityId}-edit`;

const valuesOf = (activity: Activity): ActivityFormValues => ({
  name: activity.name,
  description: activity.description,
  time: activity.time ?? '',
  cost: centsToInput(activity.costCents),
});

/** ITN-12: the photos of a saved activity, through the shared uploader (GEN-08). */
function ActivityPhotos({ activity, onChanged }: { activity: Activity; onChanged: () => unknown }) {
  const t = useTranslations('activityList');
  const [images, setImages] = useState<readonly ImageReference[]>(activity.images);
  return (
    <ImageUploader
      label={t('photosOfName', { name: activity.name })}
      images={images}
      onChange={(update) => {
        setImages(update);
        void onChanged();
      }}
      upload={(file) => uploadImage({ kind: 'activity', id: activity.id }, file)}
      remove={(image) => removeImage({ kind: 'activity', id: activity.id, imageId: image.id })}
    />
  );
}

function ActivityDetails({ activity }: { activity: Activity }) {
  const t = useTranslations('activityList');
  return (
    <>
      {activity.description ? <p className="day-card-notes">{activity.description}</p> : null}
      {activity.costCents !== null ? <p className="activity-cost">{t('costAmount', { amount: formatMoney(activity.costCents, activity.currency) })}</p> : null}
      {activity.images.length > 0 ? (
        <ul className="activity-photos">
          {activity.images.map((image, index) => (
            <li key={image.id}>
              <Image src={image.url} alt={t('namePhotoIndex', { name: activity.name, index: index + 1 })} width={128} height={96} unoptimized />
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}

interface ActivityListProps {
  itineraryId: string;
  day: ItineraryDay;
  currency?: string;
  /** The form open on this day: `activityId` null is the form for a new activity. */
  open: { activityId: string | null } | null;
  /** What was typed in the open form before its card was rebuilt. */
  draft: ActivityFormValues | null;
  onOpen: (activityId: string | null) => void;
  onClose: (focusId: string) => void;
  onDraftChange: (draft: ActivityFormValues) => void;
  /** Re-reads the itinerary: the order of activities and the budget totals come from the backend. */
  onChanged: () => Promise<unknown>;
}

/** ITN-10: the activities of one day, with add, edit and delete. */
export function ActivityList({ itineraryId, day, currency, open, draft, onOpen, onClose, onDraftChange, onChanged }: ActivityListProps) {
  const toFriendlyError = useFriendlyError();
  const t = useTranslations('activityList');
  const confirm = useConfirm();
  const toast = useToast();
  const n = day.dayNumber;

  async function remove(activity: Activity) {
    try {
      const deleted = await confirm({
        title: t('deleteName', { name: activity.name }),
        message: activityDeletionMessage(activity),
        confirmLabel: t('deleteActivity'),
        cancelLabel: t('keepActivity'),
        destructive: true,
        onConfirm: () => deleteActivity(activity.id),
      });
      if (!deleted) return;
      toast.success(t('activityDeleted'));
    } catch (failure) {
      const { message, hint } = toFriendlyError(failure);
      toast.error(`${message} ${hint}`);
      // Anything but "already gone" leaves the activity as it was.
      if (!(failure instanceof ApiError && failure.statusCode === 404)) return;
    }
    await onChanged();
  }

  return (
    <div className="activities">
      {day.activities.length > 0 ? (
        <ul className="activity-list" aria-label={t('activitiesOnDayN', { n })}>
          {day.activities.map((activity) => (
            <li key={activity.id} className="activity" aria-labelledby={`activity-${activity.id}-name`}>
              <h4 className="activity-name">
                {activity.time ? <span className="activity-time">{activity.time} </span> : null}
                <span id={`activity-${activity.id}-name`}>{activity.name}</span>
              </h4>
              {open?.activityId === activity.id ? (
                <>
                  <ActivityForm
                    label={t('editActivityName', { name: activity.name })}
                    defaultValues={draft ?? valuesOf(activity)}
                    currency={activity.currency}
                    submitLabel={t('saveActivity')}
                    onDraftChange={onDraftChange}
                    onCancel={() => onClose(editActivityButtonId(activity.id))}
                    onSave={async (values) => {
                      await updateActivity(activity.id, toUpdateBody(values));
                      await onChanged();
                      onClose(editActivityButtonId(activity.id));
                      toast.success(t('activitySaved'));
                    }}
                  />
                  <ActivityPhotos activity={activity} onChanged={onChanged} />
                </>
              ) : (
                <>
                  <ActivityDetails activity={activity} />
                  <div className="row-actions">
                    <button
                      type="button"
                      id={editActivityButtonId(activity.id)}
                      className="btn btn-sm"
                      aria-label={t('editActivityName', { name: activity.name })}
                      onClick={() => onOpen(activity.id)}
                    >
                      {t('edit')}
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-quiet-danger"
                      aria-label={t('deleteActivityName', { name: activity.name })}
                      onClick={() => void remove(activity)}
                    >
                      {t('delete')}
                    </button>
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="field-hint">{t('noActivitiesYet')}</p>
      )}

      {open && open.activityId === null ? (
        <>
          <ActivityForm
            label={t('addActivityToDayN', { n })}
            defaultValues={draft ?? EMPTY_ACTIVITY}
            currency={currency}
            submitLabel={t('addActivity')}
            onDraftChange={onDraftChange}
            onCancel={() => onClose(addActivityButtonId(day.id))}
            onSave={async (values) => {
              await addActivity(itineraryId, day.id, toCreateBody(values));
              await onChanged();
              onClose(addActivityButtonId(day.id));
              toast.success(t('activityAdded'));
            }}
          />
          <p className="field-hint">{t('youCanAddPhotosAfterSaving')}</p>
        </>
      ) : (
        <button
          type="button"
          id={addActivityButtonId(day.id)}
          className="btn btn-sm btn-primary"
          aria-label={t('addActivityToDayN', { n })}
          onClick={() => onOpen(null)}
        >
          {t('addActivity')}
        </button>
      )}
    </div>
  );
}
