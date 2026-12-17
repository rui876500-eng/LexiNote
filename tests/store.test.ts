import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { GlossaryFileStore } from '../electron/store';

const tempDirs: string[] = [];

function createTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cixia-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('GlossaryFileStore', () => {
  it('initializes seed glossary, persists edits atomically, and caps rotating backups at 10', () => {
    const configDir = createTempDir();
    const store = new GlossaryFileStore(configDir);

    const initial = store.loadGlossary();
    expect(initial.data.terms.length).toBeGreaterThanOrEqual(4);
    expect(fs.existsSync(initial.status.glossaryFile)).toBe(true);

    for (let i = 0; i < 12; i += 1) {
      store.saveGlossary(initial.data, true);
    }
    const backups = store.listBackups();
    expect(backups.length).toBe(10);
  });

  it('migrates glossary file when switching to a new custom data directory', () => {
    const configDir = createTempDir();
    const nextDataDir = createTempDir();
    const store = new GlossaryFileStore(configDir);

    const initial = store.loadGlossary();
    const switched = store.setDataDir(nextDataDir);

    expect(switched.status.dataDir).toBe(path.resolve(nextDataDir));
    expect(switched.data.terms.length).toBe(initial.data.terms.length);
    expect(fs.existsSync(path.join(nextDataDir, 'glossary.json'))).toBe(true);
  });

  it('supports JSON export, merge import with pre-backup, and Markdown export', () => {
    const configDir = createTempDir();
    const ioDir = createTempDir();
    const store = new GlossaryFileStore(configDir);

    const { data } = store.loadGlossary();
    const jsonPath = path.join(ioDir, 'export.json');
    const mdPath = path.join(ioDir, 'export.md');

    store.exportJsonToFile(data, jsonPath);
    store.exportMarkdownToFile(data, mdPath);

    expect(fs.existsSync(jsonPath)).toBe(true);
    expect(fs.readFileSync(mdPath, 'utf-8')).toContain('幂等性');

    // Modify exported JSON by adding one extra term and merge back
    const parsed = JSON.parse(fs.readFileSync(jsonPath, 'utf-8')) as typeof data;
    parsed.terms.push({
      ...parsed.terms[0],
      id: 'imported-extra',
      term: 'Entropy',
      zhTranslation: '熵增',
      plainExplanation: '事物放任不管时自然会越来越乱。',
    });
    fs.writeFileSync(jsonPath, JSON.stringify(parsed, null, 2), 'utf-8');

    const imported = store.importFromFile(jsonPath, 'merge');
    expect(imported.importedCount).toBe(1);
    expect(imported.data.terms.some((t) => t.id === 'imported-extra')).toBe(true);
    expect(imported.status.backupCount).toBeGreaterThanOrEqual(1);
  });
});
