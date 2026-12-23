# Incident Report – Lead Desk

## Overview

This document describes the six bugs identified in the Lead Desk application, their root causes, and the implemented fixes.

## 1. Late-night leads missing from morning digest

**Root cause:** The digest date calculation did not correctly handle the Indian Standard Time (IST) calendar-day boundary.

**Fix:** Added `server/lib/dates.js` with a reusable IST date-window calculation. Updated `server/lib/digest.js` to query the previous IST calendar day using an inclusive start and exclusive end timestamp.

**Regression test:** Verifies the digest window for a fixed UTC timestamp and confirms the correct IST date boundaries.

## 2. Today's lead counter resetting on the live site

**Root cause:** The counter was stored in a local JavaScript variable. Lambda instances do not share in-memory state, so the counter could reset when instances changed.

**Fix:** Removed the in-memory counter. The dashboard now calculates today's lead count directly from persistent database records using IST day boundaries.

**Regression test:** Inserts leads with different timestamps and verifies that only today's IST leads are counted.

## 3. Slow lead listing

**Root cause:** The lead listing performed additional database queries for each lead to retrieve owner names and note counts. This caused an N+1 query problem.

**Fix:** Replaced the repeated queries with SQL LEFT JOINs and an aggregated note-count subquery. Added indexes for frequently queried columns in migration 004.

**Regression test:** Existing lead-listing tests verify the returned records and note-related functionality.

## 4. Managers seeing leads belonging to other teams

**Root cause:** The original `leadScope` allowed managers to access leads from every team.

**Fix:** Updated `server/lib/access.js` so administrators can access all leads, managers can access only their own team's leads, and members are restricted to their permitted team and ownership scope. Applied the same authorization check to individual lead and note endpoints.

**Regression tests:** Verify team filtering and prevent managers from viewing or adding notes to another team's leads.

## 5. Notes disappearing after migration

**Root cause:** Migration 003 used an incorrect condition when copying existing note text into the new `content` column. It checked for non-null content instead of missing content.

**Fix:** Kept the already-applied migrations unchanged and added migration 004, which copies `body` into `content` wherever `content IS NULL`.

**Regression test:** Creates a note with existing body text and null content, runs the repair SQL, and verifies that the content is restored.

## 6. Duplicate leads and thank-you messages

**Root cause:** Repeated form submissions could create multiple leads and trigger multiple thank-you messages because the server did not enforce submission idempotency.

**Fix:** Added a partial unique index on non-empty `submission_id` values in migration 004. The API checks for an existing submission and uses SQLite conflict handling to prevent duplicate lead creation. Only the request that successfully creates the lead sends the thank-you message.

**Regression test:** Sends two simultaneous requests with the same submission ID and verifies that only one lead and one outbox email record are created.

## Database migration safety

Migration 004 was added instead of modifying migrations 001, 002, or 003 because those migrations may already have been applied in production.

## Verification

- `npm test` – 10 tests passed.
- `npm run build` – production build verified.
- `git diff --check` – no whitespace errors.
