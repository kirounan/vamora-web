import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, afterEach, before, beforeEach, test } from 'node:test';
import { JSDOM } from 'jsdom';
import { createServer } from 'vite';
import { createElement, act, useState } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
let vite, Enrollment, AdminApp, Operation, CompetitionRevision, SettingsPanel, Dialog, root, dom, calls, respond, createRoot;
const originals = { window: globalThis.window, document: globalThis.document, FormData: globalThis.FormData, Event: globalThis.Event, HTMLElement: globalThis.HTMLElement, fetch: globalThis.fetch };
const competition = {
  name: 'Roster verification', type: 'GAMEDAY', status: 'DRAFT', uniqueCode: 'ROSTER', location: 'Test pitch', players: [], matches: [], groups: [], admins: [], rounds: [], captainRequests: [], tournamentSlots: [], resultPhotos: [],
  id: 'competition-1', updatedAt: '2026-10-27T12:00:00.000Z', maxPlayersPerTeam: 6, playersInMatch: 5,
  teams: [{ id: 'team-1', name: 'Falcons', approvalStatus: 'APPROVED', members: Array.from({ length: 5 }, (_, i) => ({ userId: 'p' + i, user: { id: 'p' + i, name: 'Player ' + i }, isStarter: true })) }],
};
before(async () => {
  const initialDom = new JSDOM('<div></div>');
  globalThis.window = initialDom.window; globalThis.document = initialDom.window.document;
  ({ createRoot } = await import('react-dom/client'));
  Object.assign(globalThis, originals); initialDom.window.close();
  vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' });
  Dialog = (await vite.ssrLoadModule('/src/admin/AdminDialog.tsx')).default;
  Enrollment = (await vite.ssrLoadModule('/src/admin/PlayerEnrollment.tsx')).default;
  AdminApp = (await vite.ssrLoadModule('/src/admin/AdminApp.tsx')).default;
  ({ Operation } = await vite.ssrLoadModule('/src/admin/components.tsx'));
  ({ CompetitionRevision } = await vite.ssrLoadModule('/src/admin/revision.ts'));
  ({ SettingsPanel } = await vite.ssrLoadModule('/src/admin/TournamentPanels.tsx'));
});
after(async () => { await vite?.close(); });
beforeEach(() => {
  dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost/admin' });
  Object.assign(globalThis, { window: dom.window, document: dom.window.document, FormData: dom.window.FormData, Event: dom.window.Event, HTMLElement: dom.window.HTMLElement, IS_REACT_ACT_ENVIRONMENT: true });
  dom.window.HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  dom.window.HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
  calls = [];
  respond = async () => new Response(JSON.stringify({ user: { id: 'new-guest', name: 'Late Guest' }, teamId: 'team-1' }), { status: 201, headers: { 'Content-Type': 'application/json' } });
  globalThis.fetch = async (url, options = {}) => { calls.push({ url, options }); return respond(url, options); };
  root = createRoot(document.getElementById('root'));
});
afterEach(async () => {
  await act(async () => root.unmount()); dom.window.close();
  Object.assign(globalThis, originals); delete globalThis.IS_REACT_ACT_ENVIRONMENT;
});
const render = async (element) => act(async () => root.render(element));
const submit = async () => act(async () => document.querySelector('form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })));

test('rating alerts open a protected retry and clear after verification', async () => {
  let missing = true;
  respond = async url => {
    if (url.endsWith('/auth/session')) return Response.json({ username: 'admin', csrfToken: 'check' });
    if (url.endsWith('/rating-issues/m1/retry')) {
      missing = false;
      return Response.json({ status: 'recovered' });
    }
    return Response.json(missing ? [{ id: 'm1', competition: 'Cup', home: 'A', away: 'B',
      endedAt: '2026-12-25T14:00:00Z', missing: 21, attempts: 0, reason: 'Missing ratings' }] : []);
  };
  await render(createElement(MemoryRouter, { initialEntries: ['/admin/ratings/issues'] },
    createElement(Routes, null, createElement(Route, { path: '/admin/*', element: createElement(AdminApp) }))));
  assert.match(document.querySelector('.rating-alert').textContent, /21 missing ratings/);
  assert.equal(document.querySelector('.rating-count').textContent, '1');
  await act(async () => document.querySelector('.rating-issues button').click());
  const retry = calls.find(call => call.url.endsWith('/retry'));
  assert.equal(retry.options.headers['X-Admin-CSRF'], 'check');
  assert.equal(document.querySelector('.rating-alert'), null);
  assert.match(document.body.textContent, /No outstanding rating issues/);
});

test('Cup settings expose scoped rules with an impact preview and revision', async () => {
  const c = {
    ...competition, type: 'TOURNAMENT', status: 'ONGOING',
    allowPlayerReEntry: false, substitutionsLimit: null,
    tournamentSettings: { thirdPlaceMatch: false },
    tournamentSlots: [{ id: 'final', isThirdPlace: false }],
    rules: { substitutionLock: null, thirdPlaceEnableLock: null, thirdPlaceDisableLock: null },
  };
  const changes = [];
  const run = async (...args) => {
    changes.push(args);
    return c.updatedAt;
  };
  const show = (record) => createElement(CompetitionRevision.Provider, { value: c.updatedAt },
    createElement(SettingsPanel, { competition: record, editable: false, run, saved: async () => {} }));
  await render(show(c));
  assert.equal(document.querySelector('input[name=capacity]'), null);
  const reentry = document.querySelector('input[name=allowPlayerReEntry]');
  await act(async () => reentry.click());
  reentry.form.elements.reason.value = 'Agree on rolling substitutes';
  await submit();
  assert.deepEqual(changes[0].slice(0, 3),
    ['SUBSTITUTION_RULES', { allowPlayerReEntry: true, substitutionsLimit: null }, 'Agree on rolling substitutes']);
  assert.equal(changes[0][4], c.updatedAt);

  const select = document.querySelector('select');
  await act(async () => {
    select.value = 'true';
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
  assert.match(select.form.textContent, /Add or repair the third-place slot/);
  select.form.elements.reason.value = 'Schedule the bronze match';
  await act(async () => select.form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
  assert.deepEqual(changes[1].slice(0, 3),
    ['THIRD_PLACE_RULE', { thirdPlaceMatch: true }, 'Schedule the bronze match']);
  assert.equal(changes[1][4], c.updatedAt);

  await render(show({ ...c, rules: {
    substitutionLock: 'Finish the running match.',
    thirdPlaceEnableLock: 'Semifinals started.',
    thirdPlaceDisableLock: 'Semifinals started.',
  } }));
  assert.equal(document.querySelector('form'), null);
  assert.match(document.body.textContent, /Finish the running match/);
  assert.match(document.body.textContent, /Semifinals started/);
});
async function fillEnrollment() {
  await setText(document.querySelector('input[name=name]'), 'Late Guest');
  document.querySelector('input[name=reason]').value = 'Late arrival approved';
  document.querySelector('select[name=teamId]').value = 'team-1';
}
test('name-only guest enrollment carries team, reason and revision without silently changing capacity', async () => {
  let saved = false, closed = false;
  await render(createElement(Enrollment, { competition, saved: async () => { saved = true; }, close: () => { closed = true; } }));
  await fillEnrollment(); await submit();
  assert.equal(calls.length, 1);
  const body = JSON.parse(calls[0].options.body);
  assert.equal(body.name, 'Late Guest'); assert.equal(body.teamId, 'team-1');
  assert.equal(body.expectedUpdatedAt, competition.updatedAt); assert.equal(body.reason, 'Late arrival approved');
  assert.ok(body.requestId); assert.ok(!('maxPlayersPerTeam' in body));
  assert.equal(calls[0].options.credentials, 'include');
  assert.equal(saved, true); assert.equal(closed, true);
});
test('failed enrollment retains inputs and reuses its request ID when retried', async () => {
  respond = async () => new Response(JSON.stringify({ message: 'Team is full. Increase capacity explicitly.' }), { status: 400, headers: { 'Content-Type': 'application/json' } });
  let closed = false;
  await render(createElement(Enrollment, { competition, saved: async () => {}, close: () => { closed = true; } }));
  await fillEnrollment(); await submit(); await submit();
  assert.match(document.querySelector('[role=alert]').textContent, /Team is full/);
  assert.equal(document.querySelector('input[name=name]').value, 'Late Guest');
  assert.equal(JSON.parse(calls[0].options.body).requestId, JSON.parse(calls[1].options.body).requestId);
  assert.equal(closed, false);
});
test('registered-player enrollment requires a selected search result', async () => {
  await render(createElement(Enrollment, { competition, saved: async () => {}, close: () => {} }));
  await act(async () => document.querySelector('input[value=registered]').click());
  document.querySelector('input[name=reason]').value = 'Approved';
  await submit();
  assert.equal(calls.length, 0); assert.match(document.querySelector('[role=alert]').textContent, /Choose a player/);
});
test('admin login keeps credentials out of browser storage and uses the separate admin endpoint', async () => {
  respond = async (url) => new Response(JSON.stringify(url.endsWith('/auth/login')
    ? { username: 'operator', csrfToken: 'csrf-test' } : { message: 'Sign in' }),
  { status: url.endsWith('/auth/login') ? 201 : 401, headers: { 'Content-Type': 'application/json' } });
  await render(createElement(MemoryRouter, { initialEntries: ['/admin'] }, createElement(AdminApp)));
  document.querySelector('input[name=username]').value = 'operator';
  document.querySelector('input[name=password]').value = 'test-password';
  await submit();
  const login = calls.find((c) => c.url.endsWith('/admin/auth/login'));
  assert.ok(login); assert.equal(login.url, 'https://api.vamora.net/api/v1/admin/auth/login');
  assert.deepEqual(JSON.parse(login.options.body), { username: 'operator', password: 'test-password' });
  assert.equal(login.options.credentials, 'include'); assert.ok(!login.options.headers.Authorization);
  assert.equal(window.localStorage.length, 0); assert.equal(window.sessionStorage.length, 0);
});
test('admin is unlisted and every static host entry serves a private English shell', async () => {
  const { getPageMeta, renderHead } = await vite.ssrLoadModule('/src/lib/seo.ts');
  for (const path of ['/admin', '/admin/competitions/test-id']) {
    const meta = getPageMeta(path); assert.equal(meta.locale, 'en'); assert.equal(meta.index, false);
    assert.match(renderHead(meta), /noindex, nofollow/); assert.equal(meta.canonical, undefined);
  }
  const [sitemap, layout, serve, vercel, prerender] = await Promise.all(['public/sitemap.xml', 'src/components/Layout.tsx', 'public/serve.json', 'vercel.json', 'scripts/prerender.mjs'].map((path) => readFile(path, 'utf8')));
  assert.ok(!sitemap.includes('/admin')); assert.ok(!layout.includes('/admin'));
  for (const host of [JSON.parse(serve), JSON.parse(vercel)]) {
    assert.ok(host.rewrites.some((r) => r.source === '/admin' && r.destination === '/admin/index.html'));
    assert.ok(host.headers.some((h) => h.source === '/admin' && h.headers.some((v) => v.key === 'X-Robots-Tag' && v.value === 'noindex, nofollow')));
  }
  assert.match(prerender, /dist\/admin\/index\.html/);
});
test('an open live-operation form advances its own revision and explicitly reviews independent changes', async () => {
  const submitted = [];
  let updateExternally;
  function Harness() {
    const [revision, setRevision] = useState('2026-10-27T12:00:00.000Z');
    updateExternally = setRevision;
    return createElement(CompetitionRevision.Provider, { value: revision }, createElement(Operation, {
      title: 'Record event', onSubmit: async (form) => {
        submitted.push(form.get('expectedUpdatedAt'));
        const next = '2026-10-27T12:00:0' + submitted.length + '.000Z';
        setRevision(next); return next;
      },
    }, createElement('input', { name: 'player', defaultValue: 'Chosen player' })));
  }
  await render(createElement(Harness));
  await act(async () => document.querySelector('summary').click());
  document.querySelector('input[name=reason]').value = 'Match event';
  await submit(); await submit();
  assert.deepEqual(submitted, ['2026-10-27T12:00:00.000Z', '2026-10-27T12:00:01.000Z']);
  assert.equal(document.querySelector('details').open, true);
  await act(async () => updateExternally('2026-10-27T12:00:05.000Z'));
  assert.equal(document.querySelector('input[name=expectedUpdatedAt]').value, '2026-10-27T12:00:02.000Z');
  await act(async () => [...document.querySelectorAll('button')].find((b) => b.textContent === 'Use latest data').click());
  assert.equal(document.querySelector('input[name=expectedUpdatedAt]').value, '2026-10-27T12:00:05.000Z');
  assert.equal(document.querySelector('input[name=player]').value, 'Chosen player');
});

const settle = async () => { for (let i = 0; i < 4; i++) await act(async () => new Promise(resolve => setTimeout(resolve, 30))); };
const button = (text, scope = document) => [...scope.querySelectorAll('button')].find(b => b.textContent.trim() === text);
async function setText(input, value) { await act(async () => { Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, value); input.dispatchEvent(new Event('input', { bubbles: true })); }); }
const click = async element => { assert.ok(element); await act(async () => element.click()); };
async function openCompetition(data, section = 'teams') {
  await act(async () => root.render(null));
  respond = async (url, options) => Response.json(url.endsWith('/auth/session') ? { username: 'verification', csrfToken: 'csrf' }
    : options.method === 'POST' ? { user: { id: 'guest', name: 'New name-only player' }, teamId: 'team-1' } : data);
  await render(createElement(MemoryRouter, { initialEntries: ['/admin/competitions/competition-1/' + section] }, createElement(Routes, null, createElement(Route, { path: '/admin/*', element: createElement(AdminApp) }))));
  await settle();
}
for (const type of ['GAMEDAY', 'GROUP_KNOCKOUT']) for (const status of ['DRAFT', 'OPEN', 'ONGOING']) {
  test(`team modal and direct name-only enrollment work in ${type} ${status}`, async () => {
    await openCompetition({ ...competition, type, status });
    const trigger = [...document.querySelectorAll('button')].find(b => b.textContent.startsWith('Manage team'));
    trigger.focus(); await click(trigger);
    const dialog = document.querySelector('dialog[open]'); assert.ok(dialog);
    assert.match(dialog.textContent, /Current roster/); assert.match(dialog.textContent, /Player 0/);
    assert.equal(document.activeElement, dialog.querySelector('h2'));
    await click(button('Add player to this team', dialog));
    assert.equal(document.querySelectorAll('dialog').length, 1);
    assert.equal(dialog.querySelector('select[name=teamId]').value, 'team-1');
    assert.equal(dialog.querySelector('input[value=new]').checked, true);
    assert.match(dialog.textContent, /No app, email, or password needed/);
    await setText(dialog.querySelector('input[name=name]'), 'New name-only player');
    dialog.querySelector('input[name=reason]').value = 'Approved arrival';
    await act(async () => dialog.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    assert.equal(document.querySelectorAll('dialog[open]').length, 1);
    assert.match(dialog.textContent, /Current roster/);
    const body = JSON.parse(calls.find(c => c.options.method === 'POST').options.body);
    assert.equal(body.name, 'New name-only player'); assert.equal(body.teamId, 'team-1'); assert.ok(body.expectedUpdatedAt);
    await click(button('Close', document.querySelector('dialog')) || document.querySelector('[aria-label="Close workspace"]'));
    assert.equal(document.querySelector('dialog'), null); assert.equal(document.activeElement, trigger);
  });
}
test('Players empty state has visible enrollment and team-card entry preselects its team', async () => {
  await openCompetition(competition, 'players');
  assert.ok(document.querySelector('section button.primary'));
  await click(button('Add player', document.querySelector('section')));
  assert.ok(document.querySelector('dialog[open] input[name=name]'));
  assert.equal(document.querySelector('select[name=teamId]').value, '');
  await click(document.querySelector('[aria-label="Close workspace"]'));
  await click([...document.querySelectorAll('nav[aria-label="Report sections"] a')].find(a => a.textContent === 'Teams'));
  await click(document.querySelector('.admin-team .primary'));
  assert.equal(document.querySelector('dialog select[name=teamId]').value, 'team-1');
  await click(button('Back to team', document.querySelector('dialog')));
  assert.match(document.querySelector('dialog').textContent, /Current roster/);
});
test('pending and archived team modals explain why enrollment is unavailable', async () => {
  for (const approvalStatus of ['PENDING', 'CANCELLED']) {
    await openCompetition({ ...competition, teams: [{ ...competition.teams[0], approvalStatus }] });
    await click(document.querySelector('.admin-team button'));
    assert.equal(button('Add player to this team', document.querySelector('dialog')), undefined);
    assert.match(document.querySelector('dialog').textContent, approvalStatus === 'PENDING' ? /Approve this team/ : /archived and cannot receive players/);
    await click(document.querySelector('[aria-label="Close workspace"]'));
  }
});
test('polling updates preserve enrollment inputs and require review of the new revision', async () => {
  const props = { competition, initialTeamId: 'team-1', close() {}, async saved() {} };
  await render(createElement(Enrollment, props));
  await fillEnrollment();
  await render(createElement(Enrollment, { ...props, competition: { ...competition, updatedAt: '2026-11-05T14:00:00Z' } }));
  assert.equal(document.querySelector('input[name=name]').value, 'Late Guest');
  assert.equal(document.querySelector('select[name=teamId]').value, 'team-1');
  assert.match(document.body.textContent, /competition changed/);
  await click(button('Review using latest data')); await submit();
  assert.equal(JSON.parse(calls[0].options.body).expectedUpdatedAt, '2026-11-05T14:00:00Z');
});
test('a team becoming unavailable never silently enrolls the player without their team', async () => {
  const props = { competition, initialTeamId: 'team-1', close() {}, async saved() {} };
  await render(createElement(Enrollment, props)); await fillEnrollment();
  await render(createElement(Enrollment, { ...props, competition: { ...competition, teams: [] } }));
  assert.match(document.body.textContent, /selected team was removed/i);
  assert.equal(button('Add player to competition').disabled, true);
  assert.ok(!document.body.textContent.includes('Saving…'));
  await submit(); assert.equal(calls.length, 0);
});
test('dialog blocks backdrop dismissal and Escape during saving, then restores focus', async () => {
  let closed = 0;
  const trigger = document.createElement('button'); document.body.append(trigger); trigger.focus();
  const props = { title: 'Add player', context: 'Verification', screen: 'enroll', busy: true, close() { closed++; } };
  await render(createElement(Dialog, props, createElement('input')));
  await click(document.querySelector('dialog')); assert.equal(closed, 0);
  await act(async () => document.querySelector('dialog').dispatchEvent(new Event('cancel', { cancelable: true })));
  assert.equal(closed, 0); assert.equal(document.querySelector('[aria-label="Close workspace"]').disabled, true);
  await render(createElement(Dialog, { ...props, busy: false }));
  await act(async () => document.querySelector('dialog').dispatchEvent(new Event('cancel', { cancelable: true })));
  assert.equal(closed, 1);
  await act(async () => root.render(null)); assert.equal(document.activeElement, trigger);
});

for (const source of ['virtual', 'registered']) {
  test(`enrollment searches and selects an existing ${source} player`, async () => {
    respond = async url => Response.json(url.includes('/users?') ? { items: [{ id: source + '-player', name: 'Existing Player' }] } : { user: { id: source + '-player', name: 'Existing Player' }, teamId: 'team-1' });
    await render(createElement(Enrollment, { competition, initialTeamId: 'team-1', saved: async () => {}, close() {} }));
    await click(document.querySelector('input[value=' + source + ']'));
    if (source === 'registered') await setText(document.querySelector('.admin-person-picker input'), 'Existing');
    await act(async () => new Promise(resolve => setTimeout(resolve, 300)));
    await click(document.querySelector('.admin-person-results button'));
    document.querySelector('input[name=reason]').value = 'Selected from search';
    await submit();
    const body = JSON.parse(calls.find(c => c.options.method === 'POST').options.body);
    assert.equal(body.userId, source + '-player'); assert.equal(body.teamId, 'team-1'); assert.equal(body.name, undefined);
  });
}

test('a full roster explains the explicit capacity adjustment before submission', async () => {
  await render(createElement(Enrollment, { competition: { ...competition, maxPlayersPerTeam: 5 }, initialTeamId: 'team-1', close() {}, async saved() {} }));
  assert.match(document.body.textContent, /Capacity is never increased automatically/);
  await click(document.querySelector('.admin-capacity input[type=checkbox]'));
  assert.ok(document.querySelector('input[name=capacity]'));
  assert.equal(calls.length, 0);
});

test('team-only removal explains retention, previews affected fixtures and sends only the membership action', async () => {
  await openCompetition({ ...competition, matches: [{ id: 'scheduled-1', status: 'SCHEDULED', homeTeamId: 'team-1', awayTeamId: null, homeTeamNickname: null, awayTeamNickname: 'Visitors', homePlayers: ['p0'], awayPlayers: [], events: [], scheduledTime: '2026-11-05T16:00:00Z' }] });
  await click([...document.querySelectorAll('.admin-team button')].find(b => b.textContent.startsWith('Manage team')));
  const dialog = document.querySelector('dialog');
  await click([...dialog.querySelectorAll('summary')].find(s => s.textContent === 'Remove from team'));
  const form = [...dialog.querySelectorAll('form')].find(f => f.closest('details').querySelector('summary').textContent === 'Remove from team');
  await act(async () => { const select = form.querySelector('select'); select.value = 'p0'; select.dispatchEvent(new Event('change', { bubbles: true })); });
  assert.match(form.textContent, /player stays enrolled in the competition/i);
  assert.match(form.textContent, /normal roster lock remains enforced/i);
  assert.match(form.textContent, /1 scheduled lineup needs review/);
  assert.match(form.querySelector('a').href, /\/live\?matchId=scheduled-1/);
  form.querySelector('input[name=reason]').value = 'Urgent team correction';
  await act(async () => form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
  const body = JSON.parse(calls.find(c => c.options.method === 'POST').options.body);
  assert.equal(body.action, 'REMOVE_TEAM_MEMBER'); assert.deepEqual(body.data, { teamId: 'team-1', userId: 'p0' });
});
