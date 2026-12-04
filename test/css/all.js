/**
 * Test individual CSS extracts.
 *
 * The tests run against the curated view of the extracts.
 *
 * Note: the tests are not run against the `@webref/css` package view of the
 * data because that view is a strict subset of the curated view.
 */

import { describe, it } from 'node:test';
import { strict as assert } from 'node:assert';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import index from '../../curated/index.json' with { type: 'json' };
import { definitionSyntax } from 'css-tree';
import { study } from 'strudy';

const scriptPath = path.dirname(fileURLToPath(import.meta.url));
const curatedFolder = path.join(scriptPath, '..', '..', 'curated', 'css');

// Expected content in CSS extracts
const cssValues = [
  { type: 'property', prop: 'properties', value: 'value' },
  { type: 'extended property', prop: 'properties', value: 'newValues' },
  { type: 'at-rule', prop: 'atrules', value: 'value' },
  { type: 'descriptor', prop: 'atrules', value: 'descriptors' },
  { type: 'selector', prop: 'selectors', value: 'value' },
  { type: 'value space', prop: 'values', value: 'value' }
];

// CSS anomalies that are not currently enforced
const ignorableAnomalies = [
  // Some of the anomalies reported are (at least temporarily) false positives,
  // e.g., when the unscoped dfn is in a spec that has not yet been published
  // to /TR. Ignoring for now.
  'cssScoped',

  // Ignore warnings that are reported in the raw CSS extracts and that, by
  // definitions, include things that *may* be interesting to look into, though
  // maybe not. Some of these warnings could lead to syntax patches in Webref,
  // but there's no reason to block data curation on them. The analysis should
  // rather be done in Strudy.
  'cssWarning'
];

function writeAnomalies(report) {
  return 'CSS anomalies found:\n' +
    report.map(anomaly => anomaly.content).join('\n');
}

describe(`The curated view of CSS extracts`, async () => {
  // Load and parse individual CSS extracts from the curated folder
  const all = {};
  try {
    const files = await fs.readdir(curatedFolder);
    for (const f of files) {
      const text = await fs.readFile(path.join(curatedFolder, f), 'utf8');
      all[path.basename(f, '.json')] = JSON.parse(text);
    }
  } catch (err) {
    it('contains valid JSON data', () => {throw err;});
  }

  it('passes Strudy\'s scrutiny', async function () {
    const crawl = [];
    for (const [shortname, css] of Object.entries(all)) {
      const spec = index.results.find(s =>
        s.shortname === shortname ||
        s.series.shortname === shortname);
      crawl.push({
        shortname,
        series: spec.series,
        title: shortname,
        crawled: '',
        css
      });
    }
    const studyOptions = { what: ['css'], structure: 'flat' };
    const report = await study(crawl, studyOptions);
    const results = report.results
      .filter(anomaly => !ignorableAnomalies.includes(anomaly.name));
    assert.equal(results.length, 0, writeAnomalies(results));
  });

  // Collect all property names across all specs for longhands validation
  const allPropertyNames = new Set();
  for (const data of Object.values(all)) {
    for (const prop of data.properties) {
      allPropertyNames.add(prop.name);
    }
  }

  for (const [shortname, data] of Object.entries(all)) {
    describe(`The CSS extract for ${shortname} in the curated view`, () => {
      it('contains a link to the underlying spec', async () => {
        assert(data);
        assert(data.spec);
        assert(data.spec.title);
      });

      const spec = index.results.find(s => s.nightly?.url === data.spec.url);
      for (const { type, prop, value } of cssValues) {
        for (const desc of data[prop]) {
          const name = desc.name;
          if (!desc[value]) {
            continue;
          }
          if (type === 'descriptor') {
            for (const dfn of desc[value]) {
              it(`defines a valid ${type} "${dfn.name}" for at-rule "${name}"`, () => {
                assert.strictEqual(dfn.for, name);
                assert.doesNotThrow(() => {
                  const ast = definitionSyntax.parse(dfn.value);
                  assert(ast.type);
                }, `Invalid definition value: ${dfn.value}`);
              });
            }
          }
          else {
            it(`defines a valid ${type} "${name}"`, () => {
              assert.doesNotThrow(() => {
                const ast = definitionSyntax.parse(desc[value]);
                assert(ast.type);
              }, `Invalid definition value: ${desc[value]}`);
            });
          };

          if (desc.values) {
            for (const value of desc.values) {
              if (!value.value) {
                continue;
              }
              it(`defines a valid value "${value.name}" for ${type} "${name}"`, () => {
                assert.doesNotThrow(() => {
                  const ast = definitionSyntax.parse(value.value);
                  assert(ast.type);
                }, `Invalid definition value: ${value.value}`);
              });
            }
          }
        }
      }

      // Validate that all longhands in shorthand properties exist
      for (const prop of data.properties) {
        if (prop.longhands && Array.isArray(prop.longhands)) {
          for (const longhand of prop.longhands) {
            it(`has valid longhand "${longhand}" for shorthand "${prop.name}"`, () => {
              assert(
                allPropertyNames.has(longhand),
                `Longhand "${longhand}" for shorthand "${prop.name}" does not exist in any CSS extract`
              );
            });
          }
        }
      }
    });
  }
});
