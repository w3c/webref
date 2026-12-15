import { it } from 'node:test';
import { strict as assert } from 'node:assert';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { dropCSSPropertyDuplicates } from '../../tools/drop-css-property-duplicates.js';

const ed = new URL('../../ed/', import.meta.url);
const read = async url => JSON.parse(await fs.readFile(url, 'utf8'));

it('retains Multicol’s column-width base and the Sizing 4 extension', async t => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'webref-css-'));
  t.after(() => fs.rm(folder, { recursive: true, force: true }));
  await fs.mkdir(path.join(folder, 'css'));
  const names = ['css-multicol-2', 'css-sizing-3', 'css-sizing-4', 'css-gaps-1'];
  const index = await read(new URL('index.json', ed));
  index.results = index.results.filter(spec => names.includes(spec.shortname));
  await fs.writeFile(path.join(folder, 'index.json'), JSON.stringify(index));
  const sample = { name: 'column-rule-width', value: '<length>' };
  const raw = {};
  for (const spec of index.results) {
    const css = await read(new URL(spec.css, ed));
    raw[spec.shortname] = css.properties.find(p => p.name === 'column-width');
    css.properties = raw[spec.shortname] ? [raw[spec.shortname]] : [];
    if (['css-multicol-2', 'css-gaps-1'].includes(spec.shortname)) {
      css.properties.push(sample);
    }
    css.selectors = css.values = css.atrules = [];
    await fs.writeFile(path.join(folder, spec.css), JSON.stringify(css));
  }
  await dropCSSPropertyDuplicates(folder);
  const props = async name => (await read(path.join(folder, 'css', name + '.json'))).properties;
  assert.deepEqual(await props('css-multicol'), [raw['css-multicol-2']]);
  assert.deepEqual(await props('css-sizing'), []);
  assert.deepEqual(await props('css-sizing-4'), [raw['css-sizing-4']]);
  assert.deepEqual(await props('css-gaps'), [sample]);
});
