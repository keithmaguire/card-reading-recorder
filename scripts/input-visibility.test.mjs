import test from 'node:test';
import assert from 'node:assert/strict';
import { verticalBoundsVisible } from './input-visibility.mjs';
test('native focus edge allowance is bounded to one CSS pixel', () => {
  assert.equal(verticalBoundsVisible(948.15625, 1000.15625, 1000), true);
  assert.equal(verticalBoundsVisible(-0.25, 52, 1000), true);
  assert.equal(verticalBoundsVisible(948, 1001.01, 1000), false);
  assert.equal(verticalBoundsVisible(-1.01, 52, 1000), false);
  assert.equal(verticalBoundsVisible(0, NaN, 1000), false);
});
