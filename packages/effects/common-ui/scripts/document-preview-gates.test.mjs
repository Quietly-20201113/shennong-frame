import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCommonUiPreviewStages, runPreviewStages, selectPreviewStages } from './document-preview-gates.mjs';
import { COMMON_UI_PREVIEW_VERSION } from './document-preview-artifact-identity.mjs';

const stages = createCommonUiPreviewStages({ runRoot: 'unused', baselineRoot: 'baseline', toolchainRoot: 'consumer' });
test('artifact commands target the unique current candidate filename', () => {
  assert(stages[5].args[1].endsWith(`shennong-common-ui-${COMMON_UI_PREVIEW_VERSION}.tgz`));
});
test('stage8 forwards the explicit supplemental joint receipt without replacing stage7 history', () => {
  const configured = createCommonUiPreviewStages({ runRoot: 'unused', baselineRoot: 'baseline', toolchainRoot: 'consumer', jointReceipt: 'supplemental/joint-browser.json' });
  assert.equal(configured[7].args[6], 'supplemental/joint-browser.json');
  assert.deepEqual(configured[6], stages[6]);
});
test('exactly eight bounded stages contain no publication/install or source-alias command', () => {
  assert.equal(stages.length, 8);
  assert(!JSON.stringify(stages).match(/publish|install|alias/));
  assert(stages[5].name.includes('actual tar'));
  assert(stages[6].name.includes('same-tar'));
});
for (const stopAt of [0, 3, 7]) for (const failure of [{ status: 1 }, { status: null, signal: 'SIGTERM' }, { status: null, error: new Error('cannot spawn') }]) {
  test(`failure at stage ${stopAt + 1} stops every later stage (${failure.signal ?? failure.status})`, () => {
    let calls = 0;
    const history = [];
    assert.throws(() => runPreviewStages(stages, () => calls++ === stopAt ? failure : { status: 0 }, (entry) => history.push(entry)), /failed/);
    assert.equal(calls, stopAt + 1);
    assert.equal(history.at(-1).status, 'failed');
  });
}
test('all successful stages run once in order', () => {
  let calls = 0;
  const history = [];
  runPreviewStages(stages, () => { calls++; return { status: 0 }; }, (entry) => history.push(entry));
  assert.equal(calls, 8);
  assert.deepEqual(history.map((entry) => entry.stage), [1, 2, 3, 4, 5, 6, 7, 8]);
});
test('missing plugin arguments cannot shift the consumer into a receipt position', () => {
  assert.equal(stages[6].args[3], '');
  assert.equal(stages[6].args[4], '');
  assert.equal(stages[6].args[5], 'consumer');
});
test('resume preserves same artifact stages and absolute stage numbering', () => {
  const prior = { status: 'partial', through: 6, history: stages.slice(0, 6).map((stage) => ({ stage: stage.number, status: 'passed' })) };
  const selected = selectPreviewStages(stages, 7, 7, prior), history = [];
  runPreviewStages(selected, () => ({ status: 0 }), (entry) => history.push(entry));
  assert.deepEqual(history.map((entry) => entry.stage), [7]);
  assert(!selected.some((stage) => /pack|build/.test(stage.name)));
});
for (const prior of [undefined, { status: 'failed', through: 6, history: [] }, { status: 'partial', through: 5, history: [] }, { status: 'partial', through: 6, history: [{ stage: 6, status: 'passed' }] }]) {
  test(`rejects invalid resume checkpoint ${JSON.stringify(prior)}`, () => {
    assert.throws(() => selectPreviewStages(stages, 7, 7, prior));
  });
}

