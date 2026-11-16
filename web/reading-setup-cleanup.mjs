// Browser-test-only lifecycle helper; importing this module acquires no resources.
export async function withCleanup(run, steps) {
  let result, primary;
  let failed = false;
  try {
    result = await run();
  } catch (error) {
    failed = true;
    primary = error;
  }
  const failures = [];
  for (const [label, cleanup] of steps) {
    try {
      await cleanup();
    } catch (error) {
      failures.push(new Error(`Cleanup failed: ${label}`, { cause: error }));
    }
  }
  if (failures.length) {
    throw new AggregateError(
      failed ? [primary, ...failures] : failures,
      failed ? "Browser test failed; cleanup also failed" : "Browser cleanup failed",
      failed ? { cause: primary } : undefined,
    );
  }
  if (failed) throw primary;
  return result;
}
