'use client';

import { useTranslations } from 'next-intl';
import { ImageUploader, type ImageReference } from '@/components/ImageUploader';
import { removeImage, uploadImage } from '@/api/uploads';
import styles from './hotelModerator.module.css';

export function HotelPhotoManager({
  hotelId,
  images,
  onChange,
}: {
  hotelId: string;
  images: readonly ImageReference[];
  onChange: (update: (images: readonly ImageReference[]) => ImageReference[]) => void;
}) {
  const t = useTranslations('hotelPhotoManager');
  return (
    <div className={styles.card}>
      <h2>{t('hotelPhotos')}</h2>
      <p className={styles.description}>{t('addUpToFivePhotosOf')}</p>
      <ImageUploader
        label={t('hotelPhotos')}
        images={images}
        onChange={onChange}
        upload={(file) => uploadImage({ kind: 'hotel', id: hotelId }, file)}
        remove={(image) => removeImage({ kind: 'hotel', id: hotelId, imageId: image.id })}
      />
    </div>
  );
}
