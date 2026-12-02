import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, readdir, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { finished, pipeline } from 'node:stream/promises';
import type { MultipartFile } from '@fastify/multipart';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.schema.js';

@Injectable()
export class UploadService {
  readonly uploadDir: string;

  constructor(configService: ConfigService<Env, true>) {
    this.uploadDir = path.resolve(process.cwd(), configService.get('UPLOAD_DIR', { infer: true }));
  }

  async saveSingleFile(part: MultipartFile) {
    await mkdir(this.uploadDir, { recursive: true });

    const originalName = sanitizeFilename(part.filename || 'file');
    const filename = `${randomUUID()}-${originalName}`;
    const destPath = resolveSafeChild(this.uploadDir, filename);

    await this.writeStreamToFile(part, destPath);
    const info = await stat(destPath);

    return {
      filename,
      originalName,
      mimetype: part.mimetype,
      size: info.size,
      url: `/uploads/${encodeURIComponent(filename)}`,
    };
  }

  async saveChunk(part: MultipartFile, hash: string, index: number) {
    const chunkDir = resolveSafeChild(this.uploadDir, `temp_${hash}`);
    await mkdir(chunkDir, { recursive: true });

    const chunkPath = resolveSafeChild(chunkDir, String(index));
    await this.writeStreamToFile(part, chunkPath);
    const info = await stat(chunkPath);

    return {
      hash,
      index,
      size: info.size,
    };
  }

  async mergeChunks(hash: string, rawFilename: string) {
    const chunkDir = resolveSafeChild(this.uploadDir, `temp_${hash}`);

    let entries: string[];
    try {
      entries = await readdir(chunkDir);
    } catch {
      throw new NotFoundException('Chunk directory not found or expired');
    }

    const sortedChunks = entries
      .filter((entry) => /^\d+$/.test(entry))
      .sort((a, b) => Number(a) - Number(b));

    if (sortedChunks.length === 0) {
      throw new BadRequestException('No chunks available to merge');
    }

    const safeName = sanitizeFilename(rawFilename);
    const filename = `${randomUUID()}-${safeName}`;
    const destPath = resolveSafeChild(this.uploadDir, filename);

    const writeStream = createWriteStream(destPath);
    try {
      for (const chunkName of sortedChunks) {
        const chunkPath = resolveSafeChild(chunkDir, chunkName);
        const readStream = createReadStream(chunkPath);
        for await (const buffer of readStream) {
          if (!writeStream.write(buffer)) {
            await once(writeStream, 'drain');
          }
        }
      }
      writeStream.end();
      await finished(writeStream);
    } catch (error) {
      writeStream.destroy();
      await rm(destPath, { force: true });
      throw error;
    }

    await rm(chunkDir, { recursive: true, force: true });
    const info = await stat(destPath);

    return {
      filename,
      size: info.size,
      url: `/uploads/${encodeURIComponent(filename)}`,
    };
  }

  private async writeStreamToFile(part: MultipartFile, destPath: string): Promise<void> {
    try {
      await pipeline(part.file, createWriteStream(destPath));
      if (part.file.truncated) {
        await rm(destPath, { force: true });
        throw new PayloadTooLargeException('Uploaded file exceeds maximum allowed size');
      }
    } catch (error) {
      await rm(destPath, { force: true });
      throw error;
    }
  }
}

export function sanitizeFilename(rawName: string): string {
  const base = path.basename(rawName).trim();
  const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/^\.+/, '');
  return cleaned || 'file';
}

function resolveSafeChild(parentDir: string, childName: string): string {
  const resolved = path.resolve(parentDir, childName);
  const relative = path.relative(parentDir, resolved);
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new BadRequestException('Invalid file path');
  }
  return resolved;
}
