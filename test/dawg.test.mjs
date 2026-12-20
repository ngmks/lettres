import fs from 'node:fs';
import { Dawg } from '../js/dawg.js';
const d = new Dawg(new Uint32Array(fs.readFileSync('data/ods8.dawg').buffer.slice(0)));
const src = fs.readFileSync(process.argv[2], 'utf8').split(/\r?\n/).filter(w => /^[A-Z]{2,15}$/.test(w));
const set = new Set(src);
let n = 0, bad = 0;
for (const w of d.words()) { n++; if (!set.has(w)) { bad++; if (bad < 5) console.log('extra', w); } }
let miss = 0; for (const w of src) if (!d.has(w)) { miss++; if (miss < 5) console.log('miss', w); }
console.log({ enumerated: n, expected: set.size, extra: bad, missing: miss });
for (const w of ['KA','QI','WOK','BIJOUX','ZA','OK','XYZ','A','ANTICONSTITUTIONNELLEMENT']) console.log(w, d.has(w));
