import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { Clock } from './clock.ts';

function at(t: TestContext) {
  let ms = 1000;
  t.mock.method(performance, 'now', () => ms);
  return { clock: new Clock(), pass: (by: number) => void (ms += by) };
}
const near = (got: number, wanted: number) => assert.ok(Math.abs(got - wanted) < 1e-9, `${got}, not ${wanted}`);

test('the time goes on between messages, at the speed of the film', (t) => {
  const { clock, pass } = at(t);
  clock.tell(10, 2);
  pass(50);
  near(clock.now(), 10.1);
});

test('it stands still with the film', (t) => {
  const { clock, pass } = at(t);
  clock.tell(10, 0);
  pass(5000);
  near(clock.now(), 10);
});

test('a message that came late does not turn it back', (t) => {
  const { clock, pass } = at(t);
  clock.tell(10, 1);
  pass(120);
  clock.tell(10.1, 1);
  near(clock.now(), 10.12);
  // And it waits for the film rather than staying ahead.
  pass(10);
  near(clock.now(), 10.12);
  pass(30);
  near(clock.now(), 10.14);
});

test('a seek does, and so does a film that is somewhere else', (t) => {
  const { clock, pass } = at(t);
  clock.tell(10, 1);
  pass(100);
  clock.tell(10, 1, true);
  near(clock.now(), 10);
  clock.tell(4, 1);
  near(clock.now(), 4);
});

test('without news it does not run away', (t) => {
  const { clock, pass } = at(t);
  clock.tell(10, 1);
  pass(60_000);
  near(clock.now(), 11.5);
});
