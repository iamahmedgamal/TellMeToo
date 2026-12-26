// Round-5 cross-review hardening regressions (web lab parity with backend):
// blocked/reported content must not resurface, admin approval must not
// resurrect rejected content, no self-send, no other-profile internal id,
// and the HTTP transport fails closed on malformed responses.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createLab, createHttpTransport, safeProfile} from '../src/lab.mjs';

const lab = role => { const a = createLab(); a.signIn({eighteen: true, role}); return a; };
const req = (a, m, p, b = {}, key = crypto.randomUUID()) => a.request(m, '/v1' + p, b, key);

test('blocked sender leaves inbox, feed, profile posts and reactions', async () => {
  const a = lab('member');
  await req(a, 'POST', '/profiles/salma-demo/block', {blocked: true});
  assert.ok(!(await req(a, 'GET', '/inbox')).items.some(q => q.id === 'in-3'));
  assert.ok(!(await req(a, 'GET', '/feed')).items.some(q => q.id === 'feed-2'));
  assert.ok(!(await req(a, 'GET', '/profiles/omar-demo')).posts.some(q => q.id === 'feed-2'));
  await assert.rejects(req(a, 'POST', '/questions/feed-2/react', {reaction: 'heart'}), /forbidden/);
});

test('reported question cannot be published or enter the creator queue', async () => {
  const a = lab('member');
  await req(a, 'POST', '/reports', {targetId: 'in-1', reason: 'spam'});
  assert.ok(!(await req(a, 'GET', '/inbox')).items.some(q => q.id === 'in-1'));
  await assert.rejects(
    req(a, 'POST', '/questions/in-1/publish', {answer: 'ans', confirmPublic: true}),
    /publish_forbidden/);

  const c = lab('creator');
  c.signIn({eighteen: true, role: 'admin'});
  await req(c, 'PATCH', '/admin/config', {creatorEnabled: true});
  c.signIn({eighteen: true, role: 'creator'});
  const {event} = await req(c, 'POST', '/creator/events', {title: 'Demo session'});
  await req(c, 'POST', '/reports', {targetId: 'in-1', reason: 'spam'});
  const queue = await req(c, 'GET', '/creator/events/' + event.id + '/queue');
  assert.ok(!queue.items.some(q => q.id === 'in-1'));
  await assert.rejects(
    req(c, 'POST', '/creator/events/' + event.id + '/questions/in-1/decision', {decision: 'approve'}),
    /forbidden/);
});

test('owner report removes the selected question from the overlay', async () => {
  const a = lab('creator');
  a.signIn({eighteen: true, role: 'admin'});
  await req(a, 'PATCH', '/admin/config', {creatorEnabled: true});
  a.signIn({eighteen: true, role: 'creator'});
  const {event} = await req(a, 'POST', '/creator/events', {title: 'Demo session'});
  await req(a, 'POST', '/creator/events/' + event.id + '/questions/in-1/decision', {decision: 'approve'});
  await req(a, 'POST', '/creator/events/' + event.id + '/questions/in-1/decision',
    {decision: 'publish', confirmPublic: true});
  a.signIn({eighteen: true, role: 'admin'});
  const report = (await req(a, 'GET', '/admin/reports')).items.find(r => r.kind === 'event_publication');
  await req(a, 'POST', '/admin/reports/' + report.id + '/decision', {decision: 'approve', note: 'ok'});
  assert.ok((await req(a, 'GET', '/obs/' + event.publicSlug)).item);
  a.signIn({eighteen: true, role: 'creator'});
  await req(a, 'POST', '/reports', {targetId: 'in-1', reason: 'spam'});
  assert.equal((await req(a, 'GET', '/obs/' + event.publicSlug)).item, null);
});

test('admin approval does not resurrect owner-rejected publication', async () => {
  const a = lab('member');
  await req(a, 'POST', '/questions/in-1/publish', {answer: 'my answer', confirmPublic: true});
  await req(a, 'POST', '/questions/in-1/reject', {});
  a.signIn({eighteen: true, role: 'admin'});
  const report = (await req(a, 'GET', '/admin/reports')).items.find(r => r.kind === 'publication');
  await req(a, 'POST', '/admin/reports/' + report.id + '/decision', {decision: 'approve', note: 'ok'});
  assert.ok(!(await req(a, 'GET', '/profiles/nour-demo')).posts.some(q => q.id === 'in-1'));
  assert.ok(!(await req(a, 'GET', '/feed')).items.some(q => q.id === 'in-1'));
});

test('other-profile projections never carry the internal id', async () => {
  assert.ok(!('id' in safeProfile({id: 'demo-2', username: 'salma-demo', displayName: 'S'})));
  const a = lab('member');
  assert.ok(!('id' in (await req(a, 'GET', '/profiles/salma-demo')).profile));
  const items = (await req(a, 'GET', '/discover')).items;
  assert.ok(items.length > 0 && items.every(p => !('id' in p)));
});

test('http transport fails closed on malformed responses and error payloads', async () => {
  const original = globalThis.fetch;
  try {
    let seen;
    globalThis.fetch = async (url, init) => {
      seen = init;
      return {ok: true, status: 200, json: async () => ({fine: true})};
    };
    const typed = createHttpTransport('http://127.0.0.1:8182/', async () => ({not: 'a token'}));
    assert.deepEqual(await typed.request('GET', '/v1/me'), {fine: true});
    assert.equal(seen.headers.Authorization, undefined);
    assert.equal(seen.referrerPolicy, 'no-referrer');

    globalThis.fetch = async () => ({ok: false, status: 502, json: async () => { throw Error('html'); }});
    await assert.rejects(typed.request('GET', '/v1/me'), /invalid_response/);

    globalThis.fetch = async () => ({
      ok: false, status: 500,
      json: async () => ({error: '<script>alert(1)</script>'}),
    });
    await assert.rejects(typed.request('GET', '/v1/me'), /request_failed/);

    globalThis.fetch = async () => ({
      ok: false, status: 429, json: async () => ({error: 'quota_public_read'}),
    });
    await assert.rejects(typed.request('GET', '/v1/me'),
      e => e.code === 'quota_public_read' && e.status === 429);

    globalThis.fetch = async () => { throw Error('down'); };
    await assert.rejects(typed.request('GET', '/v1/me'), /network_error/);
  } finally {
    globalThis.fetch = original;
  }
});
