import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { ApiError } from './ApiError';

export interface StoredFile {
  url: string;
  publicId: string;
}

export interface StorageDriver {
  put(buffer: Buffer, ext: string, folder: string): Promise<StoredFile>;
  delete(publicId: string): Promise<void>;
  /** True if a URL was produced by this storage (prevents hot-linking arbitrary URLs). */
  owns(url: string): boolean;
}

export const UPLOAD_ROOT = path.resolve(process.cwd(), env.UPLOAD_DIR);

/** Development driver: writes to ./uploads, served at /uploads/* by the API. */
const localDriver: StorageDriver = {
  async put(buffer, ext, folder) {
    const now = new Date();
    const rel = path.posix.join(folder, String(now.getUTCFullYear()), String(now.getUTCMonth() + 1).padStart(2, '0'), `${crypto.randomUUID()}.${ext}`);
    const abs = path.join(UPLOAD_ROOT, ...rel.split('/'));
    await fs.mkdir(path.dirname(abs), { recursive: true });
    await fs.writeFile(abs, buffer);
    return { url: `/uploads/${rel}`, publicId: rel };
  },
  async delete(publicId) {
    const abs = path.resolve(UPLOAD_ROOT, publicId);
    if (!abs.startsWith(UPLOAD_ROOT + path.sep)) return; // never escape the upload root
    await fs.rm(abs, { force: true });
  },
  owns(url) {
    // User uploads are jpg/png/webp only. SVGs exist solely as generated demo art in uploads/seed/.
    return /^\/uploads\/[a-z0-9/_-]+\.(jpg|png|webp)$/i.test(url) || /^\/uploads\/seed\/[a-z0-9-]+\.svg$/.test(url);
  },
};

/** Production driver: Cloudinary signed REST upload (no SDK needed). */
function cloudinarySign(params: Record<string, string>): string {
  const toSign = Object.keys(params)
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('&');
  return crypto.createHash('sha1').update(toSign + env.CLOUDINARY_API_SECRET).digest('hex');
}

const cloudinaryDriver: StorageDriver = {
  async put(buffer, ext, folder) {
    const timestamp = String(Math.floor(Date.now() / 1000));
    const params = { folder: `rentease/${folder}`, timestamp };
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(buffer)], { type: `image/${ext === 'jpg' ? 'jpeg' : ext}` }));
    form.append('api_key', env.CLOUDINARY_API_KEY);
    form.append('timestamp', timestamp);
    form.append('folder', params.folder);
    form.append('signature', cloudinarySign(params));
    const res = await fetch(`https://api.cloudinary.com/v1_1/${env.CLOUDINARY_CLOUD_NAME}/image/upload`, { method: 'POST', body: form });
    if (!res.ok) {
      logger.error({ status: res.status, body: await res.text() }, 'Cloudinary upload failed');
      throw new ApiError(502, 'Image upload failed, please try again', 'UPLOAD_FAILED');
    }
    const json = (await res.json()) as { secure_url: string; public_id: string };
    return { url: json.secure_url, publicId: json.public_id };
  },
  async delete(publicId) {
    const timestamp = String(Math.floor(Date.now() / 1000));
    const form = new FormData();
    form.append('public_id', publicId);
    form.append('api_key', env.CLOUDINARY_API_KEY);
    form.append('timestamp', timestamp);
    form.append('signature', cloudinarySign({ public_id: publicId, timestamp }));
    const res = await fetch(`https://api.cloudinary.com/v1_1/${env.CLOUDINARY_CLOUD_NAME}/image/destroy`, { method: 'POST', body: form });
    if (!res.ok) logger.warn({ publicId, status: res.status }, 'Cloudinary delete failed');
  },
  owns(url) {
    return url.startsWith(`https://res.cloudinary.com/${env.CLOUDINARY_CLOUD_NAME}/image/upload/`);
  },
};

export function storage(): StorageDriver {
  if (env.STORAGE_DRIVER === 'cloudinary') {
    if (!env.CLOUDINARY_CLOUD_NAME || !env.CLOUDINARY_API_KEY || !env.CLOUDINARY_API_SECRET) {
      throw new Error('STORAGE_DRIVER=cloudinary requires CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET');
    }
    return cloudinaryDriver;
  }
  return localDriver;
}

/** Detects the real image type from magic bytes; the client-sent MIME type is not trusted. */
export function sniffImage(buf: Buffer): 'jpg' | 'png' | 'webp' | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') return 'webp';
  return null;
}
