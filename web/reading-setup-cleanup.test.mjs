import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { withCleanup } from "./reading-setup-cleanup.mjs";

const labels = ["WebSocket close", "owned Chrome termination", "server connections close", "server close", "Chrome profile removal"];

test("primary failure remains identifiable alongside every labeled cleanup failure", async () => {
  const primary = new Error("original browser assertion");
  const cleanupErrors = labels.map((label) => new Error(label));
  const attempted = [];
  await assert.rejects(withCleanup(() => { throw primary; }, labels.map((label, index) => [label, () => {
    attempted.push(label);
    if (index % 2) return Promise.reject(cleanupErrors[index]);
    throw cleanupErrors[index];
  }])), (error) => {
    assert.ok(error instanceof AggregateError);
    assert.equal(error.cause, primary);
    assert.equal(error.errors[0], primary);
    assert.deepEqual(error.errors.slice(1).map((failure) => failure.cause), cleanupErrors);
    assert.deepEqual(error.errors.slice(1).map((failure) => failure.message), labels.map((label) => `Cleanup failed: ${label}`));
    return true;
  });
  assert.deepEqual(attempted, labels);
});

test("each individual cleanup failure still allows all later owned steps", async () => {
  for (let failing = 0; failing < labels.length; failing++) {
    const attempted = [];
    const failure = new Error(labels[failing]);
    await assert.rejects(withCleanup(() => {}, labels.map((label, index) => [label, async () => {
      attempted.push(label);
      if (index === failing) throw failure;
    }])), (error) => {
      assert.ok(error instanceof AggregateError);
      assert.equal(error.errors.length, 1);
      assert.equal(error.errors[0].cause, failure);
      return true;
    });
    assert.deepEqual(attempted, labels);
  }
});

test("cleanup-only failure rejects instead of returning a successful result", async () => {
  const failure = new Error("profile still exists");
  await assert.rejects(withCleanup(() => "passed", [["profile", () => { throw failure; }]]), (error) => {
    assert.ok(error instanceof AggregateError);
    assert.equal(error.message, "Browser cleanup failed");
    assert.equal(error.errors[0].cause, failure);
    assert.equal(Object.hasOwn(error, "cause"), false);
    return true;
  });
});

test("unhandled cleanup-only rejection produces a nonzero Node exit", () => {
  const helper = new URL("./reading-setup-cleanup.mjs", import.meta.url).href;
  const child = spawnSync(process.execPath, ["--input-type=module", "--eval", `
    import { withCleanup } from ${JSON.stringify(helper)};
    await withCleanup(() => {}, [["profile", () => { throw Error("injected cleanup failure"); }]]);
  `], { encoding: "utf8", timeout: 5000 });
  assert.equal(child.error, undefined);
  assert.equal(child.signal, null);
  assert.equal(child.status, 1);
  assert.match(child.stderr, /Browser cleanup failed/);
  assert.match(child.stderr, /Cleanup failed: profile/);
  assert.match(child.stderr, /injected cleanup failure/);
});

test("success awaits every cleanup in order and preserves the result", async () => {
  const attempted = [];
  const result = await withCleanup(() => 42, labels.map((label) => [label, async () => {
    await Promise.resolve();
    attempted.push(label);
  }]));
  assert.equal(result, 42);
  assert.deepEqual(attempted, labels);
});

test("primary-only failure is rethrown unchanged after successful cleanup", async () => {
  const primary = new Error("original assertion");
  let cleaned = false;
  await assert.rejects(withCleanup(async () => { throw primary; }, [["cleanup", () => { cleaned = true; }]]), (error) => error === primary);
  assert.equal(cleaned, true);
});

test("even an undefined primary rejection is preserved", async () => {
  let caught = false;
  try {
    await withCleanup(() => Promise.reject(undefined), []);
  } catch (error) {
    caught = true;
    assert.equal(error, undefined);
  }
  assert.equal(caught, true);
});
