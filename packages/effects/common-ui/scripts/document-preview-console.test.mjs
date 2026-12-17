import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as joint from './document-preview-joint-browser.mjs';

test('trace keeps screenshots and source/action evidence without main-world snapshot injection', () => {
  assert.deepEqual(joint.JOINT_TRACE_OPTIONS, { screenshots: true, snapshots: false, sources: true });
});
test('empty console and ordinary informational messages pass', () => {
  joint.assertConsoleClean([]);
  joint.assertConsoleClean([{ type: 'log', text: 'ordinary log' }, { type: 'info', text: 'ordinary info' }]);
});
for (const type of ['error', 'warn', 'warning']) {
  test(`${type} is never silently ignored`, () => {
    assert.throws(() => joint.assertConsoleClean([{ type, text: 'unexpected diagnostic' }]), /Actual consumer console/);
  });
}
test('the former sandbox snapshot error is not whitelisted', () => {
  assert.throws(() => joint.assertConsoleClean([{ type: 'error', text: "Blocked script execution in 'about:srcdoc' because the document's frame is sandboxed and the 'allow-scripts' permission is not set." }]), /Actual consumer console/);
});
test('Vue warning cannot bypass the gate through console.log', () => {
  assert.throws(() => joint.assertConsoleClean([{ type: 'log', text: '[Vue warn]: invalid property' }]), /Actual consumer console/);
});
