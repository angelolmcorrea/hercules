import { test } from "node:test";
import assert from "node:assert/strict";
import { comoGeolocationPosition } from "./gps-posicao.ts";

test("comoGeolocationPosition: preserva lat/lng/accuracy/altitude", () => {
  const pos = comoGeolocationPosition(-23.55, -46.63, 12, 760);
  assert.equal(pos.coords.latitude, -23.55);
  assert.equal(pos.coords.longitude, -46.63);
  assert.equal(pos.coords.accuracy, 12);
  assert.equal(pos.coords.altitude, 760);
});

test("comoGeolocationPosition: accuracy/altitude ausentes viram 0/null", () => {
  const pos = comoGeolocationPosition(-23.55, -46.63, null, null);
  assert.equal(pos.coords.accuracy, 0);
  assert.equal(pos.coords.altitude, null);
});
