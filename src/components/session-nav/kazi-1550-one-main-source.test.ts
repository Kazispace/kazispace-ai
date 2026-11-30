/**
 * KAZI-1550: one main landmark per page. The workspace shell (`SessionNavShell`) owns it, so nothing rendered
 * inside the shell opens a `<main>` of its own: nested `main` landmarks are announced as two main regions.
 *
 * This scans the source, so a new page cannot bring the nesting back. Allowed: the shell itself, and the public
 * homepage, which is outside the workspace shell and has its own `main` (kazispace-ui homepage.md).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = join(__dirname, '..', '..');
const ALLOWED = new Set(['components/session-nav/session-nav-shell.tsx', 'components/home/homepage.tsx']);

function tsxFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return tsxFiles(path);
    return name.endsWith('.tsx') && !/\.test\.tsx$/.test(name) ? [path] : [];
  });
}

describe('KAZI-1550: one main landmark per page', () => {
  it('only the shell and the public homepage open a <main> (or role="main")', () => {
    const files = tsxFiles(SRC);
    // A scan that finds nothing proves nothing: the shell must be among the files read.
    expect(files.map((f) => relative(SRC, f).split(sep).join('/'))).toContain('components/session-nav/session-nav-shell.tsx');
    const offenders = files
      .map((f) => ({ file: relative(SRC, f).split(sep).join('/'), text: readFileSync(f, 'utf8') }))
      .filter(({ file }) => !ALLOWED.has(file))
      .filter(({ text }) =>
        text
          .split('\n')
          .some((line) => !/^\s*(\/\/|\*|\/\*)/.test(line) && (/<main\b/.test(line) || /role=["']main["']/.test(line))),
      )
      .map(({ file }) => file);
    expect(offenders, 'use a <div> (or <section aria-labelledby>): the shell owns the page\'s <main>').toEqual([]);
  });
});
