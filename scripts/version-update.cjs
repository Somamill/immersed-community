const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = p => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'));
const write = (p, data) => fs.writeFileSync(path.join(root, p), JSON.stringify(data, null, 2) + '\n');
const [increment, ...args] = process.argv.slice(2);
const history = read('src/version-history.json');
const current = history[0].version.split('.').map(Number);
const explicit = /^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/.test(increment || '');
if (!explicit && !['major', 'minor', 'patch'].includes(increment)) throw new Error('Usage: npm run version:update -- <major|minor|patch|version> --title "Title" --note "Change"');
const titleIndex = args.indexOf('--title');
const title = titleIndex >= 0 ? args[titleIndex + 1] : undefined;
const notes = args.flatMap((arg, i) => arg === '--note' && args[i + 1] ? [args[i + 1]] : []);
if (!title || !notes.length) throw new Error('Provide a title and at least one release note.');
let version = increment;
if (explicit) {
  const requested = increment.split('.').map(Number);
  const difference = requested.findIndex((part, index) => part !== current[index]);
  if (difference < 0 || requested[difference] < current[difference]) throw new Error('The release version must be newer.');
} else {
  const index = ['major', 'minor', 'patch'].indexOf(increment);
  current[index]++;
  for (let i = index + 1; i < 3; i++) current[i] = 0;
  version = current.join('.');
}
const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
history.unshift({ version, date, title, notes, changelogFormat: 1 });
const pkg = read('package.json'); pkg.version = version;
const lock = read('package-lock.json'); lock.version = version; lock.packages[''].version = version;
write('package.json', pkg); write('package-lock.json', lock); write('src/version-history.json', history);
const changelog = '# Version history\n\nDates use Asia/Tokyo. Each released update has a matching Git tag and GitHub Release.\n\n## [Unreleased]\n\n' + history.map(r => r.changelogFormat === 1
  ? `## [${r.version}] - ${r.date}\n\n${r.title}\n\n### Changed\n\n${r.notes.map(note => '- ' + note).join('\n')}\n`
  : `## ${r.version} — ${r.date}\n\n${r.title}\n\n${r.notes.map(note => '- ' + note).join('\n')}\n`).join('\n');
fs.writeFileSync(path.join(root, 'CHANGELOG.md'), changelog);
console.log(`Prepared v${version}. Run checks, commit, create tag v${version}, and push main plus the tag.`);
