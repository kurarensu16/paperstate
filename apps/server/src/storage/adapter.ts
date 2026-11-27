import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { ulid } from "ulid";
import { env } from "../config/env.js";

export interface StorageAdapter {
  put(key: string, data: Buffer): Promise<void>;
  getStream(key: string): Promise<Readable>;
  getStreamRange(key: string, start: number, end: number): Promise<Readable>;
  delete(key: string): Promise<void>;
  exists(key: string): Promise<boolean>;
}

const SAFE_KEY_PATTERN = /^[a-zA-Z0-9/_.-]+$/;

export class LocalFsStorageAdapter implements StorageAdapter {
  private readonly rootDir: string;
  private readonly tmpDir: string;

  constructor(dataDir = env.APP_DATA_DIR) {
    this.rootDir = path.resolve(dataDir, "storage");
    this.tmpDir = path.resolve(dataDir, "tmp");
  }

  private resolveKey(key: string): string {
    if (!key || !SAFE_KEY_PATTERN.test(key) || key.includes("..")) {
      throw new Error(`Invalid storage key: ${key}`);
    }
    const fullPath = path.resolve(this.rootDir, key);
    if (!fullPath.startsWith(this.rootDir + path.sep)) {
      throw new Error(`Storage key escapes root directory: ${key}`);
    }
    return fullPath;
  }

  async put(key: string, data: Buffer): Promise<void> {
    const targetPath = this.resolveKey(key);
    await fsp.mkdir(path.dirname(targetPath), { recursive: true });
    await fsp.mkdir(this.tmpDir, { recursive: true });

    const tempPath = path.join(this.tmpDir, `${ulid()}.tmp`);
    await fsp.writeFile(tempPath, data);
    await fsp.rename(tempPath, targetPath);
  }

  async getStream(key: string): Promise<Readable> {
    const targetPath = this.resolveKey(key);
    return fs.createReadStream(targetPath);
  }

  async getStreamRange(
    key: string,
    start: number,
    end: number,
  ): Promise<Readable> {
    const targetPath = this.resolveKey(key);
    return fs.createReadStream(targetPath, { start, end });
  }

  async delete(key: string): Promise<void> {
    const targetPath = this.resolveKey(key);
    await fsp.rm(targetPath, { force: true });
  }

  async exists(key: string): Promise<boolean> {
    const targetPath = this.resolveKey(key);
    try {
      await fsp.access(targetPath, fs.constants.F_OK);
      return true;
    } catch {
      return false;
    }
  }
}

export const storage: StorageAdapter = new LocalFsStorageAdapter();
