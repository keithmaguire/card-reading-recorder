import test from 'node:test';
import assert from 'node:assert/strict';
import { textareaText, reconcileTextarea, createInterpretationEditor } from './saved-interpretation.js';

test('native normalization is not an edit; sequential insert/delete, paste, composition and undo retain provenance', () => {
  const original = '雪𝄞\rfirst\r\nsecond\nlast😀';
  const editor = createInterpretationEditor(original);
  assert.equal(editor.input(textareaText(original)), original);
  assert.equal(editor.input('雪𝄞!\nfirst\nsecond\nlast😀'), '雪𝄞!\rfirst\r\nsecond\nlast😀');
  assert.equal(editor.input('雪𝄞!\nfirst\nsecond\nlast😀\nnew'), '雪𝄞!\rfirst\r\nsecond\nlast😀\nnew');
  assert.equal(editor.input('雪𝄞!\nfirst\nsec\nlast😀\nnew'), '雪𝄞!\rfirst\r\nsec\nlast😀\nnew');
  assert.equal(editor.input(textareaText(original)), original); // grouped undo
  assert.equal(editor.input('雪𝄞!\nfirst\nsec\nlast😀\nnew'), '雪𝄞!\rfirst\r\nsec\nlast😀\nnew'); // redo
  assert.equal(editor.input(''), '');
  assert.equal(editor.input(textareaText(original)), original);
});
test('surrogate replacement and removal of CRLF boundaries', () => {
  assert.equal(reconcileTextarea('😀\r\nB\rC', '😁\nB\nC'), '😁\r\nB\rC');
  assert.equal(reconcileTextarea('A\r\nB\rC', 'AB\nC'), 'AB\rC');
  assert.equal(reconcileTextarea('A\r\nB\rC', 'A\nx\nyB\nC'), 'A\r\nx\nyB\rC');
});
test('operation provenance distinguishes identical newline deletions in either direction', () => {
  for (const [start, end, inputType, expected] of [
    [1, 1, 'deleteContentForward', 'A\nB'],
    [2, 2, 'deleteContentBackward', 'A\nB'],
    [2, 2, 'deleteContentForward', 'A\r\nB'],
    [3, 3, 'deleteContentBackward', 'A\r\nB'],
    [1, 2, 'deleteContentForward', 'A\nB'],
  ]) {
    const editor = createInterpretationEditor('A\r\n\nB');
    editor.beforeInput({ selectionStart: start, selectionEnd: end, inputType });
    assert.equal(editor.input('A\nB'), expected);
  }
});
test('selected Unicode paste, disjoint edits, composition replacement and cached undo', () => {
  const editor = createInterpretationEditor('😀\r\nA\nB');
  const change = (start, end, type, value) => {
    editor.beforeInput({ selectionStart: start, selectionEnd: end, inputType: type });
    return editor.input(value);
  };
  assert.equal(change(0, 2, 'insertFromPaste', '雪𝄞\nA\nB'), '雪𝄞\r\nA\nB');
  assert.equal(change(7, 7, 'insertText', '雪𝄞\nA\nB!'), '雪𝄞\r\nA\nB!');
  assert.equal(change(3, 3, 'deleteContentBackward', '雪\nA\nB!'), '雪\r\nA\nB!');
  assert.equal(change(0, 1, 'insertCompositionText', '猫\nA\nB!'), '猫\r\nA\nB!');
  assert.equal(change(0, 0, 'historyUndo', '雪𝄞\nA\nB!'), '雪𝄞\r\nA\nB!');
  assert.equal(change(0, 0, 'historyRedo', '猫\nA\nB!'), '猫\r\nA\nB!');
  assert.equal(editor.input('😀\nA\nB'), '😀\r\nA\nB');
});
test('missing or stale beforeinput falls back safely and is consumed once', () => {
  const editor = createInterpretationEditor('A\r\nB');
  editor.beforeInput({ selectionStart: 99, selectionEnd: 99, inputType: 'insertText' });
  assert.equal(editor.input('!A\nB'), '!A\r\nB');
  assert.equal(editor.input('!A\nB?'), '!A\r\nB?');
  editor.beforeInput({ selectionStart: 0, selectionEnd: 0 });
  assert.equal(editor.input('!!A\nB?'), '!!A\r\nB?');
});
test('history has count and total size bounds, including oversized inputs', () => {
  const editor = createInterpretationEditor('A\r\nB');
  for (let i = 0; i < 100; i++) editor.input(i + '\nB');
  assert.ok(editor.historyUsage.count <= 32);
  for (let i = 0; i < 10; i++) editor.input(String(i).repeat(100000));
  assert.ok(editor.historyUsage.bytes <= 1024 * 1024);
  editor.input('x'.repeat(600000));
  assert.ok(editor.historyUsage.bytes <= 1024 * 1024);
  assert.equal(editor.input('A\nB'), 'A\r\nB');
});
test('hostile thousand-line values require no diff matrix', () => {
  const original = ('𝄞\r\nx\ry\n').repeat(10000);
  assert.equal(reconcileTextarea(original, '!' + textareaText(original)), '!' + original);
  assert.equal(reconcileTextarea(original, ''), '');
});
