# Classroom progress architecture

The existing simulator gains a separate server-graded checkpoint route and My Progress page. Original AZ-104 practice remains available. Its browser-local scores never grant curriculum advancement.

The current pilot has two active checkpoints: Azure storage access/private networking, and Module 1 operations inventory. Later checkpoints declare prerequisites but remain explicitly in preparation. This is not complete assessment coverage for all six phases.

## Request and evidence flow

~~~mermaid
flowchart TD
    Learner["Learner dashboard"] --> API["Authenticated classroom API"]
    Mentor["Mentor review"] --> API
    API --> Policy["Server grader and mastery rules"]
    Policy --> Store["Transactional progress store"]
    Store --> Queue["Retryable summary"]
    Queue --> Notion["Existing Notion notebook"]
~~~

## Authority

- The authenticated server context determines the learner and reviewer role. Body fields cannot impersonate either.
- Answer keys remain in the server checkpoint bank. Public question responses exclude keys, explanations and scoring components.
- The quiz threshold is 800/1,000. Critical security items must be correct and all declared objectives represented.
- A correct output is a machine check, not proof of code competence. A reviewer must inspect all essential practical checks, score every concept at 2 (independent/correct), and observe the changed task.
- Knowledge, assistance, practical evidence and review remain separate records.
- Prerequisites are checked in the same transaction that starts a protected assessment.
- Evidence and review request IDs are idempotent. Conflicting replay fails rather than overwriting the original.
- Legacy self-reports and the original browser history remain outside authoritative checkpoint records.
- Only comparable current bank/rubric/policy records enter the displayed independent-score trend. Later retention misses do not silently erase prior verification.
- Declared independence is an honor-system record. This personal learning tool is not a proctored or anti-cheating examination.

## Storage

The local desktop pilot uses built-in Node SQLite with BEGIN IMMEDIATE, WAL and FULL synchronization. Drafts, accepted submissions, evidence, reviews and projections survive a restart. The learner can open a new authenticated session against the same server and recover its latest saved draft and original deadline.

Hosted/serverless runtime explicitly refuses local disk. An optional D1 adapter implements atomic compare-and-swap using a revision-guarded UPDATE RETURNING. A pre-existing, approved shared database and scoped credential are required. No cloud resource is created by the code or by this implementation.

The single-document adapter is intentionally bounded to 1.5 MB for this small pilot. It fails clearly when capacity is reached; migrate to normalized records before broad curriculum rollout. Do not advertise it as an unlimited production learning platform.

## Reporting

Notion is a readable projection, not the grading authority. Only the Simulator progress section of My Progress & Lab Notebook may be updated. The section ends at Learning notes; other notes and child pages are preserved. A visible progress-record number prevents an old projection replacing a newer one.

A failed reporting write leaves a retryable outbox record. A lost response after a successful write is checked before retrying. Failed Notion delivery does not erase a durably accepted checkpoint.

The projection is not enabled until its private connection is configured and a real end-to-end delivery is verified. The original simulator attempt ledger is never the projection destination.

## Security boundaries

- Separate learner and reviewer codes; signed six-hour HttpOnly, SameSite=Strict cookies.
- Hosted cookies require HTTPS. POST origin checks prevent cross-origin submissions.
- Login attempts are bounded in the durable store.
- Only an explicit static-file allowlist is served locally. Banks, configuration and progress files are never static routes.
- The local launcher binds 127.0.0.1 only. It creates private access settings without printing their values.
- No arbitrary learner Python code is executed on the server. Code/test inspection is a mentor task.
- Public source uses synthetic assessment data. Never commit Local Classroom Data, exports, credentials, or private evidence.
