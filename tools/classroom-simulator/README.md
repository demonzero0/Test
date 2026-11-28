# Cloud & AI Classroom — Progress Pilot

My Progress extends the existing AZ-104 simulator with course-linked knowledge checks, practical evidence, independent explanations, and prerequisite enforcement.

## What is ready

- Azure storage access/private networking checkpoint, mapped to Labs 03 and 04.
- Module 1 operations inventory checkpoint, mapped to the existing Python, SQL and API lessons.
- A shared server record for each authenticated local session; a new session can recover saved drafts and the original assessment deadline.
- Quiz grading on the server, a minimum 800/1,000, critical security checks and separate practical/mentor verification.
- First and latest comparable scores, concept results, recorded assistance and retention-review dates.
- Evidence export and a retryable Notion-summary adapter.

Future checkpoint assessments are labeled in preparation. Prepared material, calendar dates and old self-reported scores do not grant completion.

## Start on your existing Windows desktop

Use Node 24 or newer. No npm install, Docker, paid API or Azure resource is required.

From this source folder:

~~~powershell
.\Start-Classroom.ps1
~~~

The script starts a loopback-only classroom at http://127.0.0.1:38431/progress and opens the browser. It creates Local Classroom Data/Access Settings.json with separate learner and reviewer codes. Copy the learnerCode value into the sign-in form. Keep the file private.

Use the learner code to study and submit evidence. Use the reviewer code only after a mentor has inspected the work and observed the independent changed task. Codes are never saved in browser storage.

To stop:

~~~powershell
.\Stop-Classroom.ps1
~~~

Stopping preserves progress. The old AZ-104 practice route remains available; its browser-local results do not unlock checkpoints.

## Read or review from the project workspace

~~~powershell
node classroom-admin.mjs progress --config "Local Classroom Data/Access Settings.json"
node classroom-admin.mjs queue --config "Local Classroom Data/Access Settings.json"
node classroom-admin.mjs export --config "Local Classroom Data/Access Settings.json" --output "Local Classroom Data/My Progress Export.json"
~~~

For a practical review, inspect the actual evidence, then supply a JSON file containing evidenceId, a unique requestId, the required checks, each objective rating, explanationRating, changedTaskRating and evidence-based notes.

~~~powershell
node classroom-admin.mjs review --config "Local Classroom Data/Access Settings.json" --review-file "Local Classroom Data/Observed Review.json"
~~~

Do not publish private exports or access settings.

## Verification

~~~text
node --test
~~~

The tests use isolated synthetic learners and storage. They cover server grading, score tampering, incomplete and late submissions, ownership, independent versus assisted work, prerequisite bypass, practical/understanding failures, idempotent review, transactional rollback, server draft recovery and Notion retry behavior.

Actual UI scripts also drive the API and SQLite through a controlled DOM. This is not a claim of a successful hosted or visual browser test. browser-check.mjs is available for an existing Playwright installation; no browser is installed by the project.

## Before shared hosting

See HOSTED_SETUP.md. A local SQLite file is deliberately refused on Vercel. Real shared storage, deployment access, package reconciliation and end-to-end verification remain release gates.

See ARCHITECTURE.md for the trust boundaries and CHECKPOINT_REVIEW.md for the assessment rubric.

This tool was implemented with AI assistance. Its existence is not evidence that the learner has completed the curriculum.
