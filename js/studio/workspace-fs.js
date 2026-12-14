/**
 * workspace-fs.js — Local project folder adapter for Be Heard Grammar Studio.
 * Primary: File System Access API (Chrome/Edge) for direct 1-click read/write to cloned repo.
 * Fallback: <input type="file" webkitdirectory> + downloadable JSON files (Safari/Firefox),
 * plus HTTP read-only demo loader from ./scripts/ and ./data/.
 */

import { buildManifestFromData, serializeJson } from './manifest-builder.js';

export function supportsDirectoryPicker() {
  return (
    typeof window !== 'undefined' &&
    typeof window.showDirectoryPicker === 'function'
  );
}

async function getSubDirHandle(rootHandle, parts, create = false) {
  let dir = rootHandle;
  for (const part of parts) {
    dir = await dir.getDirectoryHandle(part, { create });
  }
  return dir;
}

async function readTextFromHandle(rootHandle, relPath) {
  const parts = relPath.split('/').filter(Boolean);
  const fileName = parts.pop();
  const dir = await getSubDirHandle(rootHandle, parts, false);
  const fileHandle = await dir.getFileHandle(fileName, { create: false });
  const file = await fileHandle.getFile();
  return file.text();
}

async function writeTextToHandle(rootHandle, relPath, content) {
  const parts = relPath.split('/').filter(Boolean);
  const fileName = parts.pop();
  const dir = await getSubDirHandle(rootHandle, parts, true);
  const fileHandle = await dir.getFileHandle(fileName, { create: true });
  const writable = await fileHandle.createWritable();
  await writable.write(content);
  await writable.close();
}

/**
 * Opens a local cloned EnglishGrammar repo via showDirectoryPicker.
 */
export async function openLocalDirectoryWorkspace() {
  const rootHandle = await window.showDirectoryPicker({ mode: 'readwrite' });

  let registryText;
  try {
    registryText = await readTextFromHandle(rootHandle, 'scripts/topics_registry.json');
  } catch {
    throw new Error(
      'Thư mục vừa chọn chưa phải thư mục dự án Grammar Master. Vui lòng chọn đúng thư mục gốc có chứa thư mục data và scripts.'
    );
  }

  const registry = JSON.parse(registryText);
  if (!registry || !Array.isArray(registry.topics)) {
    throw new Error('Dữ liệu danh mục chủ đề trong thư mục không hợp lệ.');
  }

  return {
    kind: 'fs-access',
    writable: true,
    label: rootHandle.name || 'EnglishGrammar',
    rootHandle,
    registry,
    async readModeFile(topicId, modeId) {
      try {
        const text = await readTextFromHandle(
          rootHandle,
          `data/topics/${topicId}/${modeId}.json`
        );
        return JSON.parse(text);
      } catch {
        return null;
      }
    },
    async saveChanges({ registry: nextRegistry, registryDirty, dirtyPayloads, allLoadedPayloads }) {
      const payloads = new Map(allLoadedPayloads);

      // Ensure every topic x mode is loaded to compute an exact manifest.json
      const modeIds = (nextRegistry.modes || []).map((m) => m.id);
      for (const t of nextRegistry.topics || []) {
        for (const m of modeIds) {
          const key = `${t.id}:${m}`;
          if (!payloads.has(key)) {
            try {
              const raw = await readTextFromHandle(
                rootHandle,
                `data/topics/${t.id}/${m}.json`
              );
              payloads.set(key, JSON.parse(raw));
            } catch {
              // Missing mode file is skipped gracefully
            }
          }
        }
      }

      const writtenFiles = [];
      if (registryDirty) {
        await writeTextToHandle(
          rootHandle,
          'scripts/topics_registry.json',
          serializeJson(nextRegistry)
        );
        writtenFiles.push('scripts/topics_registry.json');
      }

      for (const [key, payload] of dirtyPayloads.entries()) {
        const [topicId, modeId] = key.split(':');
        const relPath = `data/topics/${topicId}/${modeId}.json`;
        await writeTextToHandle(rootHandle, relPath, serializeJson(payload));
        writtenFiles.push(relPath);
        payloads.set(key, payload);
      }

      const manifest = buildManifestFromData(nextRegistry, payloads);
      await writeTextToHandle(rootHandle, 'data/manifest.json', serializeJson(manifest));
      writtenFiles.push('data/manifest.json');

      return { manifest, writtenFiles };
    },
  };
}

/**
 * Fallback workspace backed by <input type="file" webkitdirectory>.
 */
export async function openFallbackFileListWorkspace(fileList) {
  const filesByRel = new Map();
  let rootName = 'EnglishGrammar';

  for (const file of Array.from(fileList || [])) {
    const rawRel = String(file.webkitRelativePath || file.name || '').replace(/\\/g, '/');
    const slashIdx = rawRel.indexOf('/');
    const rel = slashIdx !== -1 ? rawRel.slice(slashIdx + 1) : rawRel;
    if (slashIdx !== -1 && rootName === 'EnglishGrammar') {
      rootName = rawRel.slice(0, slashIdx) || rootName;
    }
    if (
      rel === 'scripts/topics_registry.json' ||
      (rel.startsWith('data/topics/') && rel.endsWith('.json'))
    ) {
      filesByRel.set(rel, file);
    }
  }

  const regFile = filesByRel.get('scripts/topics_registry.json');
  if (!regFile) {
    throw new Error(
      'Thư mục vừa chọn chưa phải thư mục dự án Grammar Master. Vui lòng chọn đúng thư mục gốc có chứa thư mục data và scripts.'
    );
  }
  const registry = JSON.parse(await regFile.text());

  return {
    kind: 'webkitdirectory',
    writable: false,
    label: rootName,
    registry,
    async readModeFile(topicId, modeId) {
      const f = filesByRel.get(`data/topics/${topicId}/${modeId}.json`);
      if (!f) return null;
      return JSON.parse(await f.text());
    },
    async collectOutputs({ registry: nextRegistry, registryDirty, dirtyPayloads, allLoadedPayloads }) {
      const payloads = new Map(allLoadedPayloads);
      const modeIds = (nextRegistry.modes || []).map((m) => m.id);
      for (const t of nextRegistry.topics || []) {
        for (const m of modeIds) {
          const key = `${t.id}:${m}`;
          if (!payloads.has(key)) {
            const f = filesByRel.get(`data/topics/${t.id}/${m}.json`);
            if (f) {
              payloads.set(key, JSON.parse(await f.text()));
            }
          }
        }
      }

      const outputs = [];
      if (registryDirty) {
        outputs.push({
          relPath: 'scripts/topics_registry.json',
          downloadName: 'topics_registry.json',
          content: serializeJson(nextRegistry),
        });
      }
      for (const [key, payload] of dirtyPayloads.entries()) {
        const [topicId, modeId] = key.split(':');
        outputs.push({
          relPath: `data/topics/${topicId}/${modeId}.json`,
          downloadName: `${topicId}__${modeId}.json`,
          content: serializeJson(payload),
        });
        payloads.set(key, payload);
      }
      const manifest = buildManifestFromData(nextRegistry, payloads);
      outputs.push({
        relPath: 'data/manifest.json',
        downloadName: 'manifest.json',
        content: serializeJson(manifest),
      });
      return { manifest, outputs };
    },
  };
}

/**
 * Read-only HTTP preview workspace using ./scripts/topics_registry.json & ./data/.
 */
export async function openHttpPreviewWorkspace() {
  const res = await fetch('./scripts/topics_registry.json', { cache: 'no-cache' });
  if (!res.ok) {
    throw new Error(`Không thể tải danh mục chủ đề (HTTP ${res.status}).`);
  }
  const registry = await res.json();
  return {
    kind: 'http-readonly',
    writable: false,
    label: 'Xem thử (Chỉ đọc)',
    registry,
    async readModeFile(topicId, modeId) {
      const r = await fetch(`./data/topics/${topicId}/${modeId}.json`, {
        cache: 'no-cache',
      });
      if (!r.ok) return null;
      return r.json();
    },
    async collectOutputs({ registry: nextRegistry, registryDirty, dirtyPayloads, allLoadedPayloads }) {
      const payloads = new Map(allLoadedPayloads);
      const outputs = [];
      if (registryDirty) {
        outputs.push({
          relPath: 'scripts/topics_registry.json',
          downloadName: 'topics_registry.json',
          content: serializeJson(nextRegistry),
        });
      }
      for (const [key, payload] of dirtyPayloads.entries()) {
        const [topicId, modeId] = key.split(':');
        outputs.push({
          relPath: `data/topics/${topicId}/${modeId}.json`,
          downloadName: `${topicId}__${modeId}.json`,
          content: serializeJson(payload),
        });
        payloads.set(key, payload);
      }
      const manifest = buildManifestFromData(nextRegistry, payloads);
      outputs.push({
        relPath: 'data/manifest.json',
        downloadName: 'manifest.json',
        content: serializeJson(manifest),
      });
      return { manifest, outputs };
    },
  };
}
