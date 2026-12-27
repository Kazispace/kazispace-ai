/**
 * KAZI-1550: one main landmark per page. The workspace shell (`SessionNavShell`) owns it, so nothing rendered
 * inside the shell opens a `<main>` of its own: nested `main` landmarks are announced as two main regions.
 *
 * This scans the source, so a new page cannot bring the nesting back. Allowed: the shell itself, and the public
 * homepage and the China site's articles, which are outside the workspace shell and have their own `main`
 * (kazispace-ui homepage.md).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = join(__dirname, '..', '..');
const ALLOWED = new Set(['components/session-nav/session-nav-shell.tsx', 'components/home/homepage.tsx', 'components/guide/guide-frame.tsx']);

// .ts as well as .tsx: a helper can build a <main> with createElement (#340 R1).
function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(name) && !/\.(test|test-utils)\.tsx?$/.test(name) && !name.endsWith('.d.ts') ? [path] : [];
  });
}

describe('KAZI-1550: one main landmark per page', () => {
  it('only the shell and the public pages open a <main> (JSX, role="main" or createElement)', () => {
    const files = sourceFiles(SRC);
    // A scan that finds nothing proves nothing: the shell must be among the files read.
    expect(files.map((f) => relative(SRC, f).split(sep).join('/'))).toContain('components/session-nav/session-nav-shell.tsx');
    const offenders = files
      .map((f) => ({ file: relative(SRC, f).split(sep).join('/'), text: readFileSync(f, 'utf8') }))
      .filter(({ file }) => !ALLOWED.has(file))
      .filter(({ text }) =>
        text
          .split('\n')
          .some((line) => !/^\s*(\/\/|\*|\/\*)/.test(line) && (/<main\b/.test(line) || /role=["']main["']/.test(line) || /createElement\(\s*["']main["']/.test(line))),
      )
      .map(({ file }) => file);
    expect(offenders, 'use a <div> (or <section aria-labelledby>): the shell owns the page\'s <main>').toEqual([]);
  });
});
