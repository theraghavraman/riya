import { test } from "node:test";
import assert from "node:assert/strict";
import { ChessClock } from "../src/game/ChessClock";
import { formatClock, toPgnTimeControl } from "../src/lib/timeControls";

test("clock charges the moving side and adds increment on the first move", () => {
  const c = new ChessClock({ initialSec: 60, incrementSec: 2 });
  assert.equal(c.active, null); c.resume("w"); c.press("w");
  assert.equal(c.active, "b"); assert.ok(c.read("w") > 61_900);
  assert.ok(c.read("b") <= 60_000);
});

test("takeback restoration removes increments from undone moves", () => {
  const c = new ChessClock({ initialSec: 60, incrementSec: 3 });
  c.resume("w"); const before = c.snapshot(); c.press("w"); c.press("b"); c.restore(before);
  assert.equal(c.active, "w"); assert.equal(c.read("b"), before.b);
  assert.ok(c.read("w") <= before.w && c.read("w") > before.w - 100);
});

test("zero clock flags immediately and paused clock stays fixed", () => {
  const c = new ChessClock({ initialSec: 0, incrementSec: 0 });
  c.resume("b"); assert.equal(c.flagged(), "b"); c.pause(); assert.equal(c.flagged(), null); assert.equal(c.snapshot().b, 0);
});

test("clock display and PGN tags", () => {
  assert.equal(formatClock(300_000), "5:00"); assert.equal(formatClock(9_999), "0:09.9");
  assert.equal(toPgnTimeControl(null), "-"); assert.equal(toPgnTimeControl({ initialSec: 180, incrementSec: 2 }), "180+2");
});
