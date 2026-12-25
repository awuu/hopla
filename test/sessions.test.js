'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { SessionStore } = require('../src/server/sessions');

test('token jest długi i za każdym razem inny', (t) => {
  const store = new SessionStore();
  t.after(() => store.closeAll());
  const a = store.create();
  const b = store.create();
  assert.match(a.token, /^[\w-]{32}$/);
  assert.notEqual(a.token, b.token);
});

test('link działa do 10. minuty i ani chwili dłużej', (t) => {
  let now = 0;
  const store = new SessionStore({ now: () => now });
  t.after(() => store.closeAll());
  const { token } = store.create();
  now = 10 * 60 * 1000 - 1;
  assert.ok(store.get(token));
  now += 1;
  assert.equal(store.get(token), undefined);
});

test('onEmpty odzywa się dopiero po zamknięciu ostatniej sesji', () => {
  let calls = 0;
  const store = new SessionStore({ onEmpty: () => calls++ });
  const a = store.create();
  const b = store.create();
  store.close(a.token);
  assert.equal(calls, 0);
  store.close(b.token);
  store.close(b.token);
  assert.equal(calls, 1);
});
