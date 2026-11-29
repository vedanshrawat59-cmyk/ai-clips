const DB_NAME = 'clipforge_media_vault_v1';
const STORE_NAME = 'clip_media';
const DB_VERSION = 1;

export interface CachedClipMedia {
  key: string; // `${uid}::${clipId}`
  uid: string;
  clipId: string;
  audioBlob?: Blob | null;
  videoBlob?: Blob | null;
  backdropBlob?: Blob | null;
  musicBlob?: Blob | null;
  updatedAt: number;
}

function openVaultDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open media vault'));
  });
}

async function urlToBlobSafe(url: string | null | undefined): Promise<Blob | null> {
  if (!url) return null;
  try {
    const resp = await fetch(url);
    if (!resp.ok) return null;
    return await resp.blob();
  } catch {
    return null;
  }
}

export async function saveClipMediaToVault(
  uid: string,
  clipId: string,
  media: {
    audioDataUrl: string | null;
    videoDataUrl: string | null;
    backdropImageUrl: string | null;
    musicDataUrl: string | null;
  }
): Promise<void> {
  try {
    const [audioBlob, videoBlob, backdropBlob, musicBlob] = await Promise.all([
      urlToBlobSafe(media.audioDataUrl),
      urlToBlobSafe(media.videoDataUrl),
      urlToBlobSafe(media.backdropImageUrl),
      urlToBlobSafe(media.musicDataUrl),
    ]);

    if (!audioBlob && !videoBlob && !backdropBlob && !musicBlob) return;

    const db = await openVaultDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const record: CachedClipMedia = {
        key: `${uid}::${clipId}`,
        uid,
        clipId,
        audioBlob,
        videoBlob,
        backdropBlob,
        musicBlob,
        updatedAt: Date.now(),
      };
      store.put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to write media vault'));
    });
    db.close();
  } catch {
    // Ignore IndexedDB quota or private-browsing failures silently
  }
}

export async function loadClipMediaFromVault(
  uid: string,
  clipId: string
): Promise<{
  audioDataUrl: string | null;
  videoDataUrl: string | null;
  backdropImageUrl: string | null;
  musicDataUrl: string | null;
}> {
  try {
    const db = await openVaultDb();
    const record = await new Promise<CachedClipMedia | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(`${uid}::${clipId}`);
      req.onsuccess = () => resolve(req.result as CachedClipMedia | undefined);
      req.onerror = () => reject(req.error || new Error('Failed to read media vault'));
    });
    db.close();

    if (!record) {
      return {
        audioDataUrl: null,
        videoDataUrl: null,
        backdropImageUrl: null,
        musicDataUrl: null,
      };
    }

    return {
      audioDataUrl: record.audioBlob ? URL.createObjectURL(record.audioBlob) : null,
      videoDataUrl: record.videoBlob ? URL.createObjectURL(record.videoBlob) : null,
      backdropImageUrl: record.backdropBlob ? URL.createObjectURL(record.backdropBlob) : null,
      musicDataUrl: record.musicBlob ? URL.createObjectURL(record.musicBlob) : null,
    };
  } catch {
    return {
      audioDataUrl: null,
      videoDataUrl: null,
      backdropImageUrl: null,
      musicDataUrl: null,
    };
  }
}

export async function deleteClipMediaFromVault(uid: string, clipId: string): Promise<void> {
  try {
    const db = await openVaultDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(`${uid}::${clipId}`);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to delete media from vault'));
    });
    db.close();
  } catch {
    // Ignore
  }
}
