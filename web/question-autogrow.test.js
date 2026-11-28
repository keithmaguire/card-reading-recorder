import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('./app.js', import.meta.url), 'utf8');
const fn = source.slice(source.indexOf('function syncQuestionSize('), source.indexOf('\nasync function bootstrap()'));
test('measured fallback grows without cap, shrinks, and leaves editing state alone', () => {
  let contentHeight = 20000;
  const field = { rows: 4000, value: 'unchanged', selectionStart: 4, selectionEnd: 8,
    get scrollHeight() { assert.equal(this.rows, 1); return contentHeight + 22.4; } };
  const context = { document: { getElementById: () => field }, getComputedStyle: () => ({
    lineHeight: '23.2px', paddingTop: '11.2px', paddingBottom: '11.2px',
  }) };
  runInNewContext(fn + '\nsyncQuestionSize();', context);
  assert.equal(field.rows, Math.ceil(20000 / 23.2));
  contentHeight = 23.2;
  runInNewContext(fn + '\nsyncQuestionSize();', context);
  assert.equal(field.rows, 2);
  assert.equal(field.value, 'unchanged');
  assert.equal(field.selectionStart, 4);
  assert.equal(field.selectionEnd, 8);
  context.document.getElementById = () => null;
  runInNewContext(fn + '\nsyncQuestionSize();', context);
});
