import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const MODULE_EXTENSION_RE = /\.(ts|js)$/;
const IGNORED_EXTENSION_RE = /\.(d\.ts|test\.ts|test\.js|spec\.ts|spec\.js)$/;

async function collectModuleFiles(dir: string): Promise<string[]> {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      return [];
    }
    throw err;
  }

  const files: string[] = [];
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await collectModuleFiles(fullPath)));
    } else if (
      entry.isFile() &&
      MODULE_EXTENSION_RE.test(entry.name) &&
      !IGNORED_EXTENSION_RE.test(entry.name)
    ) {
      files.push(fullPath);
    }
  }
  return files;
}

/**
 * Recursively imports all runnable TS/JS modules in {@link rootDir}.
 */
export async function loadModules<T>(
  rootDir: string,
): Promise<Array<{ filePath: string; module: T }>> {
  const files = (await collectModuleFiles(rootDir)).sort();
  const loaded: Array<{ filePath: string; module: T }> = [];

  for (const filePath of files) {
    const imported = (await import(pathToFileURL(filePath).href)) as { default?: T } & T;
    const mod = (imported.default ?? imported) as T;
    loaded.push({ filePath, module: mod });
  }

  return loaded;
}
