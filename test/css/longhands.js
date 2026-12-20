import { describe, it } from 'node:test';
import { strict as assert } from 'node:assert';
import fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { addCssLonghands } from '../../tools/add-css-longhands.js';

async function expand(t, properties) {
  const folder = await fs.mkdtemp(path.join(tmpdir(), 'webref-'));
  t.after(() => fs.rm(folder, { recursive: true, force: true }));
  await fs.mkdir(path.join(folder, 'css'));
  const file = path.join(folder, 'css', 'test.json');
  await fs.writeFile(file, JSON.stringify({ properties }));
  await addCssLonghands(folder);
  return JSON.parse(await fs.readFile(file, 'utf8')).properties;
}

describe('CSS shorthand expansion', () => {
  it('lists longhands in specification order', async t => {
    const [gap] = await expand(t, [
      { name: 'gap' }, { name: 'column-gap' }, { name: 'row-gap' }
    ]);
    assert.deepEqual(gap.longhands, ['row-gap', 'column-gap']);
  });

  it('rejects a partially known list of longhands', async t => {
    await assert.rejects(expand(t, [
      { name: 'gap' }, { name: 'row-gap' }
    ]), /longhands for "gap": column-gap$/);
  });

  it('requires all reset-only sub-properties to be known', async t => {
    const properties = [
      'animation', 'animation-name', 'animation-duration', 'animation-timing-function',
      'animation-delay', 'animation-iteration-count', 'animation-direction',
      'animation-fill-mode', 'animation-play-state', 'animation-timeline',
      'animation-range', 'animation-range-start', 'animation-range-end'
    ].map(name => ({ name }));
    await assert.rejects(expand(t, properties), /resetLonghands for "animation": animation-trigger$/);

    properties.push({ name: 'animation-trigger' });
    const [animation] = await expand(t, properties);
    assert.deepEqual(animation.resetLonghands, ['animation-range', 'animation-trigger']);
  });

  it('rejects an unknown longhand referenced in the syntax', async t => {
    await assert.rejects(expand(t, [
      { name: 'size', initial: 'see individual properties', value: "<'width'> <'height'>?" },
      { name: 'width' }
    ]), /longhands for "size": height$/);
  });
});
