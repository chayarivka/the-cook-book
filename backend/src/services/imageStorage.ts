import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { access, link, lstat, mkdir, open, readdir, realpath, unlink } from "node:fs/promises";
import path from "node:path";
import { imageBytes, ImageError } from "./imageProcessing.js";

const key = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}\.webp$/;
const temporary = (name: string) => name.endsWith(".part") && key.test(name.slice(0, -5));
const missing = (error: unknown) => (error as NodeJS.ErrnoException)?.code === "ENOENT";
export const unavailable = () => new ImageError(503, "Image storage unavailable");

async function syncDirectory(root: string) {
  if (process.platform === "win32") return;
  const dir = await open(root, "r");
  try { await dir.sync(); } finally { await dir.close(); }
}

export class ImageStorageService {
  private constructor(private readonly root: string) {}

  static async create(root: string, existingOnly = false) {
    root = path.normalize(root);
    if (!path.isAbsolute(root) || root === path.parse(root).root) throw unavailable();
    // Reject linked ancestors before creating missing components.
    let current = path.parse(root).root;
    for (const segment of path.relative(current, root).split(path.sep)) {
      current = path.join(current, segment);
      const info = await lstat(current).catch(error => {
        if (existingOnly || !missing(error)) throw unavailable();
      });
      if (info && !info.isDirectory()) throw unavailable();
      if (!info) await mkdir(current, { mode: 0o700 });
    }
    const store = new ImageStorageService(root);
    await store.checkRoot();
    await access(root, constants.R_OK | constants.W_OK);
    return store;
  }

  private async checkRoot() {
    const info = await lstat(this.root);
    if (!info.isDirectory() || path.relative(this.root, await realpath(this.root)) ||
        (process.platform !== "win32" && ((info.mode & 0o077) || info.uid !== process.getuid?.()))) {
      throw unavailable();
    }
  }

  async store(data: Buffer) {
    const name = randomUUID() + ".webp";
    const target = path.join(this.root, name);
    const temp = target + ".part";
    try {
      await this.checkRoot();
      const file = await open(temp, "wx", 0o600);
      try {
        try {
          await file.writeFile(data);
          await file.sync();
        } finally { await file.close(); }
        await link(temp, target); // Atomic publication, never overwrite a collision.
        await syncDirectory(this.root);
        return name;
      } finally {
        await unlink(temp).catch(() => console.warn("Image staging cleanup deferred"));
      }
    } catch { throw unavailable(); }
  }

  async open(name: string) {
    if (!key.test(name)) throw unavailable();
    const file = path.join(this.root, name);
    try {
      await this.checkRoot();
      if (!(await lstat(file)).isFile()) throw unavailable();
      const handle = await open(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
      try {
        const info = await handle.stat();
        if (!info.isFile() || info.size < 1 || info.size > imageBytes) throw unavailable();
        return { handle, size: info.size };
      } catch (error) { await handle.close(); throw error; }
    } catch (error) {
      if (missing(error)) return null;
      throw unavailable();
    }
  }

  async remove(name: string) {
    if (!key.test(name) && !temporary(name)) throw unavailable();
    try {
      await this.checkRoot();
      const file = path.join(this.root, name);
      if (!(await lstat(file)).isFile()) throw unavailable();
      await unlink(file);
    } catch (error) { if (!missing(error)) throw unavailable(); }
  }

  async cleanup(name: string | null) {
    if (name !== null) {
      if (!key.test(name)) { console.warn("Invalid private image reference"); return; }
      try { await this.remove(name); }
      catch { console.warn("Obsolete image cleanup deferred"); }
    }
  }

  async reconcile(references: Set<string>, apply: boolean) {
    await this.checkRoot();
    const cutoff = Date.now() - 86400000;
    const report = { missing: references.size, eligible: 0, removed: 0, failed: 0 };
    for (const name of await readdir(this.root)) {
      if (!key.test(name) && !temporary(name)) continue;
      const info = await lstat(path.join(this.root, name));
      if (!info.isFile()) continue;
      if (references.has(name)) { report.missing--; continue; }
      if (info.mtimeMs >= cutoff) continue;
      report.eligible++;
      if (apply) {
        try { await this.remove(name); report.removed++; }
        catch { report.failed++; }
      }
    }
    return report;
  }
}
