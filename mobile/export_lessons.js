/* Write ghostline/data/academy.json for the terminal game from the app's own lessons and Forge features,
   so the Academy is edited in one place: node mobile/export_lessons.js   Also run by hand after editing js/lessons.js or js/forge.js. */
const fs = require('fs'), vm = require('vm'), path = require('path'), at = f => path.join(__dirname, f);
for (const f of ['rng', 'worlds', 'forge', 'lessons']) vm.runInThisContext(fs.readFileSync(at('js/' + f + '.js'), 'utf8'));
// Sentences that describe the app's sliders and colours, and what the terminal shows instead.
const swap = [
  ['Switch to group the same eight requests', 'Group the same eight requests'],
  ['Each colour is a different client program. Pick a story.', 'Each row is a stretch of use, and each number is a different client program. Pick a story.'],
  ['Orange is hostile, pale is benign. Everything to the right of the line is flagged. Drag it and watch', 'A solid dot is hostile, a hollow one is benign. Everything to the right of the line is flagged. Move it and watch'],
  ['Each square is one alert out of 100. Orange ones are real.', 'Each mark is one alert out of 100. Solid ones are real.'],
  ['Move left until almost no orange dots are left out.', 'Use a lower number until almost no hostile dots are left out.'],
  ['Stop just right of the last pale dot.', 'Stop just right of the last benign dot.'],
  ['Drag to see each word.', 'Type a percentage to see its word.'],
  ['Search the bundled tables for `scheduled`, `valid accounts` or `prompt`.', 'Search the bundled tables: type `scheduled`, `valid accounts` or `prompt`.'],
  ['Search for `T1562.001`.', 'Type `T1562.001`.'],
  ['Search for cron', 'find cron'], ['Search for dns', 'find dns'], ['Search for direct', 'find direct'],
];
const used = new Set(), walk = o => { if (typeof o === 'string') { for (const [a, b] of swap) if (o.includes(a)) { used.add(a); o = o.replace(a, b); } return o; } if (Array.isArray(o)) return o.map(walk); if (o && typeof o === 'object') return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, walk(v)])); return o; };
const courses = walk(LEARN.courses), lost = swap.filter(s => !used.has(s[0])); if (lost.length) throw new Error('not found in the lessons: ' + lost.map(s => s[0]).join(' | '));
const forge = Object.fromEntries(Object.entries(FORGE).map(([k, f]) => [k, { noun: f.noun, feats: f.feats.map(x => x.slice(0, 2)), py: f.py }]));
fs.writeFileSync(at('../ghostline/data/academy.json'), JSON.stringify({ courses, teach: LEARN.teach, forge }, null, 1) + '\n');
