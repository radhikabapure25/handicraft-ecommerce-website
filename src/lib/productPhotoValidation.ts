import { apiFetch } from './supabaseApi';

export async function validateProductPhoto(file: File): Promise<{
  fileName: string;
  storagePath: string;
}> {
  if (file.size > 4 * 1024 * 1024) {
    throw new Error('Please choose a smaller photo (under 4 MB).');
  }
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('Choose a JPG, PNG, or WebP photo.');
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  const response = await apiFetch('/api/uploads/validate-photo', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fileName: file.name,
      base64File: btoa(binary),
      sizeBytes: file.size,
    }),
  });
  const result: unknown = await response.json();
  const data = result && typeof result === 'object'
    ? result as Record<string, unknown>
    : {};
  if (!response.ok) {
    throw new Error(typeof data.error === 'string' ? data.error : 'Please pick a real JPG, PNG, or WebP photo.');
  }

  const storagePath = typeof data.storagePath === 'string' ? data.storagePath : '';
  if (!storagePath) throw new Error('The photo upload was not saved. Please try again.');
  return {
    fileName: typeof data.fileName === 'string' ? data.fileName : file.name,
    storagePath,
  };
}
