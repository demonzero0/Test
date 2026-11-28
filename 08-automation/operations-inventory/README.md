# Operations Inventory and Reporting
Build a small, tested Python service that retrieves inventory from a local mock HTTP API, stores validated records in SQLite, and reports operational gaps.

This directory is a learning starter: no application has been implemented or deployed. All fixture records are synthetic. No credentials, real cloud identifiers, employer records, or personal data are required.

## Why this project matters
An inventory is useful only when collection failures, incomplete ownership, and repeat imports are handled predictably. This project connects administration experience with Python, HTTP, SQL, testing, and engineering explanations.

The collector and reporting API become components of a later support knowledge assistant and cloud operations platform.

## Scope
- Local development and mock services only.
- Python 3.13 is the initial compatibility target; verify and record the actual interpreter.
- Standard-library venv and pip, SQLite, pytest, FastAPI, Pydantic, HTTPX, and Uvicorn as needed.
- No orchestration framework, vector service, containers, or cloud deployment required.
- External API calls, new installations, permissions, and paid services require their applicable separate approval.

## Start here
1. Complete [the placement assessment](assessment.md) before reading generated solutions.
2. Inspect [the resource fixture](fixtures/resources.json) and [incident fixture](fixtures/incidents.json).
3. Implement one small transformation and explain it.
4. Add file handling and a useful failure test.
5. Add SQL storage and reporting.
6. Add the local HTTP boundary and integration tests.

Use Learn -> Build -> Test -> Explain -> Improve. Allow yourself to test out of a section by demonstrating its acceptance criteria.

## Fixture contract
- resources.json is an array of nine resource objects; incidents.json is an array of eight incident objects.
- resource_id and incident_id are unique positive integers.
- environment is exactly lab or production; baseline filtering uses exact lab equality.
- An absent owner key, JSON null, empty string, or whitespace-only string means missing ownership.
- Missing ownership is a valid inventory condition, not a parsing failure.
- Preserve input order in the initial Python filtering exercise and never mutate its input.
- Validate malformed IDs, names, environments, and non-string/non-null owner values in the later ingestion lesson.
- An incident references one resource and has status open or closed.
- The fixture's production labels are fictional; they do not connect to production systems.

## Milestones
| Milestone | Deliverable | Completion evidence |
| --- | --- | --- |
| Python transformation | Missing-owner report over fixture records | Correct edge cases, readable function, no input mutation |
| File and error handling | JSON input and deterministic JSON/CSV output | Invalid/empty input behavior, useful errors, sanitized logs |
| SQL persistence | Resource/incident tables and reports | Parameterized queries, correct joins, repeat import behavior |
| Local HTTP integration | Collector plus reporting API | Schema validation, explicit timeout, bounded retries, failure tests |
| Reviewable release | Setup, tests, design note, short demo | Recreated environment and independently explained change |

## Service behavior to implement
Use a local mock inventory service bound to loopback. Its GET /resources endpoint accepts page and page_size and returns an items array plus next_page (a positive integer or null). Sort fixture records by resource_id before paginating. The collector must follow next_page until null, reject a repeated page/cursor, and fail explicitly if any required page cannot be collected.

A local reporting service should expose GET /health, GET /reports/missing-owners, and GET /reports/open-incidents. The first report contains lab resources with missing ownership. The second contains every lab resource and its open-incident count, including zero counts, ordered by resource_id.

Publish a new inventory snapshot only after complete successful collection and validation. A failed refresh must retain the prior complete snapshot and report that refresh failed; do not label partial data current. Repeated ingestion of the same records must not duplicate resources or incidents. Choose and document replacement/upsert semantics and transaction boundaries.

## Tests that matter
- Owned lab records and production records are excluded from the missing-owner report.
- Missing, null, empty, and whitespace-only owners are included.
- Empty input and malformed input have distinct, documented behavior.
- Repeated ingestion does not duplicate records.
- Open-incident counts preserve resources with no incidents.
- Collection follows pagination, detects loops, and has a finite request limit.
- Timeout, malformed JSON, and 429 handling are tested through local fixtures/mocks.
- A failed refresh preserves the last complete snapshot.
- An API integration check verifies persisted records and returned report content.

Tests should check behavior and meaningful failures. No coverage percentage or completed test run is claimed by this starter.

## Reproducibility and security
Before setup, verify the installed interpreter instead of assuming a Windows launcher alias is a working Python installation. Use a project-local virtual environment. Record the Python version, declared direct dependencies, and a validated dependency lock. Test recreation from the lock before calling setup reproducible.

Bind development servers to loopback. Do not place tokens in source, fixtures, screenshots, logs, or reports. Use empty configuration examples if a later approved adapter needs authentication. Exclude virtual environments, caches, local databases, and private configuration from future commits.

## Explain your design
Write a short architecture decision covering:
- Why SQLite is sufficient for this milestone.
- How collection, validation, storage, and reporting are separated.
- What happens when an API refresh fails halfway through.
- When PostgreSQL or a managed service would become justified.
- Which work was independent, hinted, or AI-assisted.

## Suggested resources
Reading and local exercises are free; cloud/model execution is outside this milestone.
- [The Python Tutorial](https://docs.python.org/3.13/tutorial/) — selected chapters 3–8 and 12; use classes only where they help.
- [CS50 Python](https://cs50.harvard.edu/python/) — targeted remediation if the placement task shows gaps.
- [SQLBolt](https://sqlbolt.com/) — SELECT, JOIN, NULL, aggregate, insert, and table exercises.
- [sqlite3 tutorial](https://docs.python.org/3.13/library/sqlite3.html) — placeholders and transactions.
- [FastAPI Tutorial](https://fastapi.tiangolo.com/tutorial/) — request/response models, errors, dependencies, testing.
- [pytest Get Started](https://docs.pytest.org/en/stable/getting-started.html) — assertions, fixtures, exceptions, and mocks.

Estimated project effort: 28–40 focused hours depending on placement and setup. Advance by evidence, not elapsed weeks.
