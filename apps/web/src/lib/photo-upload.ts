// Profile photo upload (21 Dec): the picture is shrunk to a 512 px JPEG in the browser first,
// which also drops the camera's hidden data (including where the photo was taken). Then it goes
// straight to S3 through a 5-minute link from POST /photo-links; the returned key is saved with
// PUT /me { photoKey }.
import type { PhotoLink } from '@frostlink/shared';
import { api } from './api.ts';

const SIZE = 512;

async function toJpeg(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, SIZE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('No canvas');
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Could not read the photo'));
      },
      'image/jpeg',
      0.85,
    );
  });
}

/** Returns the key to save as photoKey. */
export async function uploadProfilePhoto(file: File): Promise<string> {
  const jpeg = await toJpeg(file);
  const link = (await api.post<PhotoLink>('/photo-links', { kind: 'PROFILE' })).body;
  if (jpeg.size > link.maxBytes) throw new Error('Photo too large');
  const form = new FormData();
  for (const [name, value] of Object.entries(link.fields)) form.append(name, value);
  form.append('file', jpeg, 'photo.jpg');
  const response = await fetch(link.url, { method: 'POST', body: form });
  if (!response.ok) throw new Error(`Upload failed: ${String(response.status)}`);
  return link.key;
}
