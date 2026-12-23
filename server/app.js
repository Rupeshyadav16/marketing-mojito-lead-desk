import express from 'express';
import { createMailer } from './lib/mailer.js';
import { leadScope } from './lib/access.js';
import { runDigest } from './lib/digest.js';
import { istDayWindow } from './lib/dates.js';

const TEAMS = ['sales', 'accounts'];

export function createApp({
  db,
  mailer = createMailer(db),
  clock = () => new Date(),
} = {}) {
  const app = express();
  app.use(express.json());

  function currentUser(req) {
    const id = Number(req.get('x-user-id'));
    if (!id) return null;

    return db.prepare('SELECT * FROM users WHERE id = ?').get(id) ?? null;
  }

  function requireUser(req, res, next) {
    const user = currentUser(req);

    if (!user) {
      return res.status(401).json({ error: 'Not signed in' });
    }

    req.user = user;
    next();
  }

  function accessibleLead(id, user) {
    const scope = leadScope(user);

    return db
      .prepare(`SELECT * FROM leads WHERE leads.id = ? AND ${scope.where}`)
      .get(Number(id), ...scope.params);
  }

  app.get('/api/health', (req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/users', (req, res) => {
    res.json(
      db.prepare('SELECT id, name, role, team FROM users ORDER BY id').all(),
    );
  });

  // Public enquiry form.
  app.post('/api/leads', async (req, res, next) => {
    try {
      const {
        name,
        email,
        phone,
        message,
        team,
        submission_id,
      } = req.body ?? {};

      if (
        !name?.trim() ||
        !email?.trim() ||
        !email.includes('@') ||
        !message?.trim()
      ) {
        return res.status(400).json({
          error: 'Name, a valid email and a message are required',
        });
      }

      const leadTeam = TEAMS.includes(team) ? team : 'sales';
      const submissionId =
        typeof submission_id === 'string' && submission_id.trim()
          ? submission_id.trim()
          : null;

      // Return the original lead if this submission was already processed.
      if (submissionId) {
        const existing = db
          .prepare('SELECT id FROM leads WHERE submission_id = ?')
          .get(submissionId);

        if (existing) {
          return res.status(200).json({
            id: Number(existing.id),
            duplicate: true,
          });
        }
      }

      let result;

      try {
        result = db
          .prepare(`
            INSERT INTO leads
              (name, email, phone, message, team, submission_id)
            VALUES (?, ?, ?, ?, ?, ?)
          `)
          .run(
            name.trim(),
            email.trim(),
            phone?.trim() || null,
            message.trim(),
            leadTeam,
            submissionId,
          );
      } catch (err) {
        // The unique index also protects against simultaneous requests.
        if (submissionId && err.code === 'SQLITE_CONSTRAINT_UNIQUE') {
          const existing = db
            .prepare('SELECT id FROM leads WHERE submission_id = ?')
            .get(submissionId);

          if (existing) {
            return res.status(200).json({
              id: Number(existing.id),
              duplicate: true,
            });
          }
        }

        throw err;
      }

      // Only the request that created the lead sends the thank-you email.
      await mailer.send({
        to: email.trim(),
        subject: 'Thanks for your enquiry',
        body: `Hi ${name.trim()}, thanks for getting in touch. Our ${leadTeam} team will reply shortly.`,
      });

      return res.status(201).json({
        id: Number(result.lastInsertRowid),
      });
    } catch (err) {
      next(err);
    }
  });

  // Calculate today's count from persistent database records.
  app.get('/api/stats', (req, res) => {
    const { start, end } = istDayWindow(clock());

    const result = db
      .prepare(`
        SELECT COUNT(*) AS count
        FROM leads
        WHERE created_at >= ? AND created_at < ?
      `)
      .get(start.toISOString(), end.toISOString());

    res.json({ leadsToday: result.count });
  });

  // List only leads the current user is allowed to see.
  // Owner and note counts are fetched in one database query.
  app.get('/api/leads', requireUser, (req, res) => {
    const scope = leadScope(req.user);

    const leads = db
      .prepare(`
        SELECT
          leads.*,
          owner.name AS owner_name,
          COALESCE(note_counts.count, 0) AS notes_count
        FROM leads
        LEFT JOIN users AS owner
          ON owner.id = leads.owner_id
        LEFT JOIN (
          SELECT lead_id, COUNT(*) AS count
          FROM notes
          GROUP BY lead_id
        ) AS note_counts
          ON note_counts.lead_id = leads.id
        WHERE ${scope.where}
        ORDER BY leads.created_at DESC
      `)
      .all(...scope.params);

    res.json(leads);
  });

  // A user must also have permission to view an individual lead.
  app.get('/api/leads/:id', requireUser, (req, res) => {
    const lead = accessibleLead(req.params.id, req.user);

    if (!lead) {
      return res.status(404).json({ error: 'Lead not found' });
    }

    const notes = db
      .prepare(`
        SELECT
          notes.id,
          notes.content AS text,
          notes.created_at,
          users.name AS author
        FROM notes
        JOIN users ON users.id = notes.author_id
        WHERE notes.lead_id = ?
        ORDER BY notes.created_at
      `)
      .all(lead.id);

    res.json({ ...lead, notes });
  });

  // A user must have access to the lead before adding a note.
  app.post('/api/leads/:id/notes', requireUser, (req, res) => {
    const text = req.body?.text?.trim();

    if (!text) {
      return res.status(400).json({ error: 'Note text is required' });
    }

    const lead = accessibleLead(req.params.id, req.user);

    if (!lead) {
      return res.status(404).json({ error: 'Lead not found' });
    }

    const result = db
      .prepare(`
        INSERT INTO notes (lead_id, author_id, body, content)
        VALUES (?, ?, ?, ?)
      `)
      .run(lead.id, req.user.id, text, text);

    res.status(201).json({
      id: Number(result.lastInsertRowid),
    });
  });

  // Called by the scheduler every morning at 9:00 AM IST.
  app.post('/api/internal/digest', async (req, res, next) => {
    try {
      res.json(await runDigest(db, mailer, clock()));
    } catch (err) {
      next(err);
    }
  });

  return app;
}