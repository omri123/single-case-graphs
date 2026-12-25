// Publish the built site and a readable copy of the source to the public repository.
//   node scripts/publish.mjs --dry-run   build and check everything, but do not push
//   node scripts/publish.mjs
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const remote = process.env.PUBLIC_REMOTE ?? 'https://github.com/omri123/single-case-graphs.git';
const dry = process.argv.includes('--dry-run');
const run = (cwd, cmd, ...args) => execFileSync(cmd, args, { cwd, stdio: 'inherit' });

const SOURCE = [
  'src', 'tests', 'reference', 'samples', 'public', 'scripts', 'index.html', 'package.json', 'package-lock.json',
  'tsconfig.json', 'vite.config.ts', 'playwright.config.ts', 'LICENSE',
  'docs/METHODS.md', 'docs/VALIDATION.md', 'docs/GLOSSARY.md',
];
const NAMES = join(root, 'scripts/private-names.txt'); // stays private

run(root, 'npm', 'test');
run(root, 'npm', 'run', 'build');
run(root, 'npx', 'playwright', 'test', '--trace', 'off', '--reporter=line');

const out = join(mkdtempSync(join(tmpdir(), 'publish-')), 'site');
run(root, 'git', 'clone', '--quiet', remote, out);
for (const f of readdirSync(out)) if (f !== '.git') rmSync(join(out, f), { recursive: true });

cpSync(join(root, 'dist'), out, { recursive: true });
cpSync(join(root, 'docs/PUBLIC-README.md'), join(out, 'README.md'));
for (const f of ['LICENSE', 'THIRD-PARTY.txt']) cpSync(join(root, f), join(out, f));
for (const f of SOURCE)
  cpSync(join(root, f), join(out, 'source', f), { recursive: true, filter: (p) => p !== NAMES && basename(p) !== '__pycache__' });

// Nothing personal may go out: stop on any email address or listed name.
const names = readFileSync(NAMES, 'utf8').split('\n').filter(Boolean);
const patterns = [/[\w.+-]+@[\w-]+\.[a-z]{2,}/gi, ...names.map((n) => new RegExp(`(?<![a-z])${n}(?![a-z0-9])`, 'gi'))];
const allowed = new Set(['noreply@anthropic.com']);
const found = [];
const files = [];
(function scan(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.name === '.git') continue;
    if (e.isDirectory()) scan(p);
    else {
      files.push(relative(out, p));
      const text = readFileSync(p, 'utf8');
      for (const re of patterns) for (const m of text.match(re) ?? []) if (!allowed.has(m)) found.push(`${relative(out, p)}: ${m}`);
    }
  }
})(out);
const banned = files.filter((f) => /(STATUS|DECISIONS|CLAUDE|BACKGROUND|FEEDBACK|SESSION-PROMPTS|GO-NO-GO|LAUNCH|EXPERT-REVIEW|ROADMAP|SPEC)\.md$|research\/|private-names/.test(f));
if (found.length || banned.length) {
  console.error('Not published. Remove these first:\n' + [...found, ...banned].join('\n'));
  process.exit(1);
}
console.log(files.join('\n'));

// The published source has to build by itself.
const check = join(dirname(out), 'check');
cpSync(join(out, 'source'), check, { recursive: true });
run(check, 'npm', 'ci', '--silent');
run(check, 'npm', 'test');
run(check, 'npm', 'run', 'build');
if (!existsSync(join(check, 'dist/index.html'))) throw new Error('The published source did not build.');

run(out, 'git', 'add', '-A');
if (!execFileSync('git', ['status', '--porcelain'], { cwd: out }).length) {
  console.log('The public site is already up to date.');
  process.exit(0);
}
const version = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
const id = ['-c', 'user.name=Claude', '-c', 'user.email=noreply@anthropic.com'];
run(out, 'git', ...id, 'commit', '--quiet', '-m', `Release ${version}`);
if (dry) console.log(`Dry run: the commit is in ${out} and was not pushed.`);
else run(out, 'git', 'push', 'origin', 'HEAD:main');
