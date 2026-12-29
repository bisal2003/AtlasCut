import Dexie, { type Table } from 'dexie';
import {
  AssetRecord,
  createEmptyProject,
  createId,
  Project,
  ProjectSchema,
} from '@travel-studio/project';

export interface StoredProjectRow {
  id: string;
  project: Project;
  thumbnailDataUrl?: string;
  updatedAt: string;
}

export interface StoredAssetRow {
  id: string;
  record: AssetRecord;
  blob: Blob;
}

class TravelStudioDatabase extends Dexie {
  projects!: Table<StoredProjectRow, string>;
  assets!: Table<StoredAssetRow, string>;

  constructor() {
    super('atlascut-travel-studio');
    this.version(1).stores({
      projects: 'id, updatedAt',
      assets: 'id',
    });
  }
}

export const db = new TravelStudioDatabase();

export class StorageQuotaError extends Error {
  constructor(message = 'Browser storage is full. Export a backup or delete old drafts.') {
    super(message);
    this.name = 'StorageQuotaError';
  }
}

function isQuotaError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = (err as { name?: string }).name;
  return name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED';
}

export async function saveProjectRecord(
  project: Project,
  thumbnailDataUrl?: string,
  expectedRevision?: number,
): Promise<{ ok: boolean; conflict?: boolean; serverRevision?: number }> {
  try {
    const existing = await db.projects.get(project.id);
    if (
      existing &&
      expectedRevision !== undefined &&
      existing.project.revision > expectedRevision
    ) {
      return {
        ok: false,
        conflict: true,
        serverRevision: existing.project.revision,
      };
    }

    await db.projects.put({
      id: project.id,
      project,
      thumbnailDataUrl: thumbnailDataUrl ?? existing?.thumbnailDataUrl,
      updatedAt: project.updatedAt,
    });
    return { ok: true };
  } catch (err) {
    if (isQuotaError(err)) {
      throw new StorageQuotaError();
    }
    throw err;
  }
}

export async function loadProjectRecord(id: string): Promise<StoredProjectRow | null> {
  const row = await db.projects.get(id);
  if (!row) return null;
  const parsed = ProjectSchema.safeParse(row.project);
  if (!parsed.success) return null;
  return { ...row, project: parsed.data };
}

export async function listDrafts(): Promise<StoredProjectRow[]> {
  const rows = await db.projects.orderBy('updatedAt').reverse().toArray();
  return rows.filter((r) => ProjectSchema.safeParse(r.project).success);
}

export async function deleteDraft(id: string): Promise<void> {
  await db.projects.delete(id);
}

export async function saveAssetBlob(record: AssetRecord, blob: Blob): Promise<void> {
  try {
    await db.assets.put({ id: record.id, record, blob });
  } catch (err) {
    if (isQuotaError(err)) {
      throw new StorageQuotaError();
    }
    throw err;
  }
}

export async function loadAssetRow(id: string): Promise<StoredAssetRow | null> {
  return (await db.assets.get(id)) ?? null;
}

export interface PackagedBackup {
  format: 'atlascut-backup-v1';
  exportedAt: string;
  project: Project;
  assets: Array<{
    record: AssetRecord;
    dataBase64: string;
  }>;
}

async function blobToBase64(blob: Blob): Promise<string> {
  const buf = await blob.arrayBuffer();
  const bytes = new Uint8Array(buf);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToBlob(b64: string, mime: string): Blob {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

export async function buildProjectBackup(project: Project): Promise<Blob> {
  const assets: PackagedBackup['assets'] = [];
  for (const id of project.assetIds) {
    const row = await db.assets.get(id);
    if (row) {
      assets.push({
        record: row.record,
        dataBase64: await blobToBase64(row.blob),
      });
    }
  }
  const payload: PackagedBackup = {
    format: 'atlascut-backup-v1',
    exportedAt: new Date().toISOString(),
    project,
    assets,
  };
  return new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json',
  });
}

export async function restoreProjectBackup(fileText: string): Promise<Project> {
  const parsed = JSON.parse(fileText) as Partial<PackagedBackup>;
  if (parsed.format !== 'atlascut-backup-v1' || !parsed.project) {
    throw new Error('Unrecognized backup format (expected atlascut-backup-v1).');
  }
  const validated = ProjectSchema.parse(parsed.project);
  const freshProject: Project = createEmptyProject({
    ...validated,
    id: createId('proj'),
    revision: 0,
    updatedAt: new Date().toISOString(),
  });

  if (Array.isArray(parsed.assets)) {
    for (const item of parsed.assets) {
      if (item.record && item.dataBase64) {
        const blob = base64ToBlob(item.dataBase64, item.record.mime);
        await saveAssetBlob(item.record, blob);
      }
    }
  }
  await saveProjectRecord(freshProject);
  return freshProject;
}
