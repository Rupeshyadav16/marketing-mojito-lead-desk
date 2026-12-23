\# AI Assistance Record – Marketing Mojito Software Developer Intern Assignment



\## Project

Lead Desk – Software Developer Intern Assignment



\## AI Assistance and Development Work



I used ChatGPT as an AI assistant during the development and debugging of this assignment.



The assistance covered the following tasks:



\### 1. Understanding the Assignment

\- Reviewed the six reported bugs and the expected behavior.

\- Understood the existing project structure and database migration requirements.

\- Identified the areas of the codebase that needed changes.



\### 2. Fixing IST Date Handling

\- Implemented IST-based calendar-day calculations.

\- Updated the digest date window to include the previous day's leads correctly.

\- Updated the daily lead counter to use persistent database records.



\### 3. Fixing Team-Based Authorization

\- Updated lead access logic.

\- Restricted managers to leads belonging to their own teams.

\- Added checks to prevent unauthorized access to another team's leads.



\### 4. Improving Database Performance

\- Reviewed lead-list queries.

\- Added database indexes through a new migration.

\- Added an index for notes lookup.



\### 5. Repairing Notes Migration

\- Created migration `004\_repair\_notes\_and\_indexes.sql`.

\- Added a repair for notes whose content was missing.

\- Preserved existing migrations 001, 002, and 003.



\### 6. Preventing Duplicate Submissions

\- Added a unique partial index for submission IDs.

\- Updated lead submission handling.

\- Added regression testing for repeated and simultaneous submissions.



\### 7. Regression Testing

\- Updated `test/leads.test.js`.

\- Added tests for authorization, duplicate submissions, IST date handling, digest behavior, and notes migration.

\- Verified that all 10 tests passed.



\### 8. Build and Code Verification

\- Ran `npm test` successfully.

\- Ran `npm run build` successfully.

\- Ran `git diff --check` successfully.



\### 9. Documentation

\- Created `INCIDENTS.md` to document the root causes, fixes, and regression tests for the reported bugs.



\## Development Environment

\- Node.js

\- Express.js

\- React

\- Vite

\- SQLite

\- JavaScript

\- PowerShell

\- Git and GitHub



\## Note

ChatGPT was used for technical guidance, debugging suggestions, and test-related assistance. The code was implemented and verified in the local project repository.



This document

