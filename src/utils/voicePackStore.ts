import { ALL_VOICE_SCRIPTS, type VoiceCueId, type VoicePackMeta } from '../data/voicePacks';

export interface CustomVoicePackRecord {
  id: string;
  name: string;
  shortName: string;
  persona: string;
  createdAt: number;
  /** Map from standardized VoiceCueId -> audio Blob */
  clips: Partial<Record<VoiceCueId, Blob>>;
}

const DB_NAME = 'wenhe_voice_packs_db_v1';
const STORE_NAME = 'voice_packs';
const DB_VERSION = 1;

function openVoiceDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open voice DB'));
  });
}

export async function loadCustomVoicePacks(): Promise<CustomVoicePackRecord[]> {
  try {
    const db = await openVoiceDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const list = (req.result as CustomVoicePackRecord[]) ?? [];
        resolve(list.sort((a, b) => b.createdAt - a.createdAt));
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function saveCustomVoicePack(
  pack: CustomVoicePackRecord
): Promise<void> {
  const db = await openVoiceDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(pack);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function deleteCustomVoicePack(packId: string): Promise<void> {
  const db = await openVoiceDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(packId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export function customPackToMeta(pack: CustomVoicePackRecord): VoicePackMeta {
  return {
    id: pack.id,
    name: pack.name,
    shortName: pack.shortName,
    persona: pack.persona,
    source: 'custom',
    clipCount: Object.keys(pack.clips).length,
    createdAt: pack.createdAt,
  };
}

const VALID_CUE_IDS = new Set<string>(ALL_VOICE_SCRIPTS.map((s) => s.id));

/**
 * Builds a custom voice pack from user-selected audio files (.mp3 / .wav / .m4a / .ogg)
 * matched automatically by filename stem (e.g. session_intro.mp3 -> 'session_intro').
 */
export async function createCustomVoicePackFromFiles(params: {
  name: string;
  persona?: string;
  files: File[];
}): Promise<{ pack: CustomVoicePackRecord; matchedCount: number; skippedNames: string[] }> {
  const clips: Partial<Record<VoiceCueId, Blob>> = {};
  const skippedNames: string[] = [];

  for (const file of params.files) {
    const stem = file.name
      .replace(/\.[^.]+$/, '')
      .trim()
      .toLowerCase();
    if (VALID_CUE_IDS.has(stem)) {
      clips[stem as VoiceCueId] = file;
    } else {
      skippedNames.push(file.name);
    }
  }

  const matchedCount = Object.keys(clips).length;
  const trimmedName = params.name.trim() || '自定义陪练声音';
  const pack: CustomVoicePackRecord = {
    id: `custom_voice_${Date.now()}`,
    name: trimmedName,
    shortName: trimmedName.slice(0, 6),
    persona:
      params.persona?.trim() ||
      `用户导入语音资源包（已匹配 ${matchedCount}/${ALL_VOICE_SCRIPTS.length} 条，缺失项自动无缝补全）`,
    createdAt: Date.now(),
    clips,
  };

  if (matchedCount > 0) {
    await saveCustomVoicePack(pack);
  }
  return { pack, matchedCount, skippedNames };
}

/**
 * Downloads a standardized JSON script specification so the user can generate
 * new voice packs (e.g. Male Coach, Gentle Yoga, Dialect Coach) in the future
 * and import them directly into the app.
 */
export function downloadVoicePackScriptTemplate(): void {
  const payload = {
    schemaVersion: '1.0',
    howToUse:
      '按每条记录的 filename 命名生成对应的 MP3/WAV 音频文件（如 session_intro.mp3、rep_1.mp3），然后在 App「今晚目标与音效设置 -> 语音资源包 -> 导入自定义语音包」中多选导入即可随时切换；未录制的条目会自动用默认女声或系统语音补齐。',
    recommendedFormat: 'MP3 24kHz 48kbps Mono (轻量清晰，整包约 1MB)',
    totalClips: ALL_VOICE_SCRIPTS.length,
    clips: ALL_VOICE_SCRIPTS,
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'wenhe-voice-pack-script-template.json';
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}
