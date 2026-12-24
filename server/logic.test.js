import test from 'node:test';
import assert from 'node:assert';
import { bucketOf, points, overs, stats } from './logic.js';
test('buckets and points', () => {
  assert.equal(bucketOf(5), '0-5'); assert.equal(bucketOf(11), '11+');
  assert.equal(points('6-10', '6-10'), 10); assert.equal(points('0-5', '6-10'), 3); assert.equal(points('0-5', '11+'), 0);
});
test('overs and stats', () => {
  assert.equal(overs(13), '2.1');
  assert.equal(stats([{ batter: 'A', offBat: 4 }, { batter: 'A', offBat: 6 }]).bat.A, 10);
});
