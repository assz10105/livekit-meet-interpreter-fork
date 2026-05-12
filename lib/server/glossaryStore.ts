import fs from 'fs/promises';
import path from 'path';

import { getLabRoot } from '@/lib/server/labRoot';

export type GlossaryTerm = {
  id: string;
  source: string;
  target: string;
  enabled?: boolean;
};

export type GlossaryFile = {
  version: 1;
  terms: GlossaryTerm[];
};

const DEFAULT_GLOSSARY: GlossaryFile = {
  version: 1,
  terms: [
    { id: 'default-1', source: '小牛工作室', target: 'Little Bull Studio', enabled: true },
  ],
};

function glossaryPath(): string {
  return path.join(getLabRoot(), 'data', 'settings', 'glossary.json');
}

export async function readGlossary(): Promise<GlossaryFile> {
  const p = glossaryPath();
  try {
    const raw = await fs.readFile(p, 'utf-8');
    const data = JSON.parse(raw) as Partial<GlossaryFile>;
    if (!data || typeof data !== 'object') return { ...DEFAULT_GLOSSARY, terms: [...DEFAULT_GLOSSARY.terms] };
    const terms = Array.isArray(data.terms) ? (data.terms as GlossaryTerm[]) : [];
    const mergedTerms = terms.length ? terms : [...DEFAULT_GLOSSARY.terms];
    return { version: 1, terms: mergedTerms };
  } catch {
    return { ...DEFAULT_GLOSSARY, terms: [...DEFAULT_GLOSSARY.terms] };
  }
}

export async function writeGlossary(next: GlossaryFile): Promise<void> {
  const p = glossaryPath();
  await fs.mkdir(path.dirname(p), { recursive: true });
  await fs.writeFile(p, JSON.stringify(next, null, 2), 'utf-8');
}

export function parseGlossaryCsv(text: string): GlossaryTerm[] {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const out: GlossaryTerm[] = [];
  let i = 0;
  for (const line of lines) {
    const parts = line.split(/[,\t]/).map((s) => s.trim());
    if (parts.length < 2) continue;
    const [source, target] = parts;
    if (!source || !target) continue;
    i += 1;
    out.push({ id: `import-${i}`, source, target, enabled: true });
  }
  return out;
}

export function glossaryToCsv(g: GlossaryFile): string {
  const rows = ['source,target'];
  for (const t of g.terms) {
    if (t.enabled === false) continue;
    const esc = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
    rows.push(`${esc(t.source)},${esc(t.target)}`);
  }
  return rows.join('\n') + '\n';
}
