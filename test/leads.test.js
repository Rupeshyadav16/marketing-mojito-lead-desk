
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { startTestServer, addUser } from './helpers.js';
import { digestWindow } from '../server/lib/digest.js';

test('health check responds', async () => {
  const t = await startTestServer();
  try {
    const res = await t.request('/api/health');
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { ok: true });
  } finally {
    await t.close();
  }
});

test('enquiry form creates a lead and sends a thank-you email', async () => {
  const t = await startTestServer();
  try {
    const res = await t.request('/api/leads', {
      method: 'POST',
      body: { name: 'Test Person', email: 'test@mail.example', message: 'Hello' },
    });
    assert.equal(res.status, 201);
    assert.equal(t.db.prepare('SELECT COUNT(*) AS n FROM leads').get().n, 1);
    assert.equal(t.db.prepare('SELECT COUNT(*) AS n FROM outbox').get().n, 1);
  } finally {
    await t.close();
  }
});

test('enquiry form rejects a missing email', async () => {
  const t = await startTestServer();
  try {
    const res = await t.request('/api/leads', {
      method: 'POST',
      body: { name: 'A', message: 'Hi' },
    });
    assert.equal(res.status, 400);
  } finally {
    await t.close();
  }
});

test('admin can list leads', async () => {
  const t = await startTestServer();
  try {
    addUser(t.db, { id: 1, role: 'admin', team: 'sales' });
    await t.request('/api/leads', {
      method: 'POST',
      body: { name: 'A', email: 'a@mail.example', message: 'Hi' },
    });
    const res = await t.request('/api/leads', { userId: 1 });
    assert.equal(res.status, 200);
    assert.equal(res.body.length, 1);
  } finally {
    await t.close();
  }
});

test('manager can only see leads belonging to their team', async () => {
  const t = await startTestServer();
  try {
    addUser(t.db, { id: 1, role: 'manager', team: 'sales' });

    await t.request('/api/leads', {
      method: 'POST',
      body: { name: 'Sales Lead', email: 'sales@mail.example', message: 'Sales', team: 'sales' },
    });

    await t.request('/api/leads', {
      method: 'POST',
      body: { name: 'Accounts Lead', email: 'accounts@mail.example', message: 'Accounts', team: 'accounts' },
    });

    const res = await t.request('/api/leads', { userId: 1 });
    assert.equal(res.status, 200);
    assert.equal(res.body.length, 1);
    assert.equal(res.body[0].team, 'sales');
  } finally {
    await t.close();
  }
});

test('manager cannot view another team lead or add notes to it', async () => {
  const t = await startTestServer();
  try {
    addUser(t.db, { id: 1, role: 'manager', team: 'sales' });

    const created = await t.request('/api/leads', {
      method: 'POST',
      body: { name: 'Accounts Lead', email: 'accounts@mail.example', message: 'Accounts', team: 'accounts' },
    });

    const id = created.body.id;

    const detail = await t.request(`/api/leads/${id}`, { userId: 1 });
    assert.equal(detail.status, 404);

    const note = await t.request(`/api/leads/${id}/notes`, {
      method: 'POST',
      userId: 1,
      body: { text: 'Unauthorized note' },
    });
    assert.equal(note.status, 404);
  } finally {
    await t.close();
  }
});

test('duplicate simultaneous submissions create one lead and one email', async () => {
  const t = await startTestServer();
  try {
    const body = {
      name: 'Duplicate Person',
      email: 'duplicate@mail.example',
      message: 'Hello',
      submission_id: 'unique-test-submission-001',
    };

    const results = await Promise.all([
      t.request('/api/leads', { method: 'POST', body }),
      t.request('/api/leads', { method: 'POST', body }),
    ]);

    assert.ok(results.every((r) => r.status === 200 || r.status === 201));
    assert.equal(t.db.prepare('SELECT COUNT(*) AS n FROM leads').get().n, 1);
    assert.equal(t.db.prepare('SELECT COUNT(*) AS n FROM outbox').get().n, 1);
  } finally {
    await t.close();
  }
});

test('today counter uses persistent IST calendar-day records', async () => {
  const fixedClock = () => new Date('2026-12-23T12:00:00.000Z');
  const t = await startTestServer({ clock: fixedClock });
  try {
    const insert = t.db.prepare(`
      INSERT INTO leads (name, email, message, team, created_at)
      VALUES (?, ?, ?, ?, ?)
    `);

    insert.run('Today', 'today@mail.example', 'Hello', 'sales', '2026-12-23T06:00:00.000Z');
    insert.run('Yesterday', 'yesterday@mail.example', 'Hello', 'sales', '2026-12-22T10:00:00.000Z');

    const res = await t.request('/api/stats');
    assert.equal(res.status, 200);
    assert.equal(res.body.leadsToday, 1);
  } finally {
    await t.close();
  }
});

test('digest window uses yesterday in IST, independent of server timezone', () => {
  const now = new Date('2026-12-23T14:30:00.000Z');
  const window = digestWindow(now);

  assert.equal(window.ymd, '2026-12-22');
  assert.equal(window.start.toISOString(), '2026-12-21T18:30:00.000Z');
  assert.equal(window.end.toISOString(), '2026-12-22T18:30:00.000Z');
});

test('migration 004 repairs notes with missing content', async () => {
  const t = await startTestServer();
  try {
    addUser(t.db, { id: 1, role: 'admin', team: 'sales' });

    const lead = t.db.prepare(`
      INSERT INTO leads (name, email, message, team)
      VALUES ('Note Lead', 'note@mail.example', 'Hello', 'sales')
    `).run();

    t.db.prepare(`
      INSERT INTO notes (lead_id, author_id, body, content)
      VALUES (?, 1, 'Original note text', NULL)
    `).run(Number(lead.lastInsertRowid));

    const migration = readFileSync(
      new URL('../server/migrations/004_repair_notes_and_indexes.sql', import.meta.url),
      'utf8',
    );

    t.db.exec(migration);

    const note = t.db.prepare('SELECT body, content FROM notes').get();
    assert.equal(note.content, 'Original note text');
  } finally {
    await t.close();
  }
});
