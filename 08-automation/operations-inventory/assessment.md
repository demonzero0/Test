# Engineering Placement Assessment
This assessment determines what to skip and what needs practice. No application or answer key is included.

Timebox: 45–60 minutes. Use documentation as needed, but attempt the first version without AI-generated code. Record Independent, Hint, or Guided for each task. If a concept is unfamiliar, describe where you got stuck.

## 1. Python transformation — 15 minutes
Using fixtures/resources.json, write a function that returns the names of resources whose environment is exactly lab and whose owner is missing, null, empty, or whitespace-only.

Preserve input order and do not mutate the input. Explain two edge cases and the distinction between a missing key and a key containing null. State the expected behavior for empty input.

If this is straightforward, change the requirement to group the matching resource names by region and explain your modification.

## 2. SQL reporting — 10 minutes
Assume these tables:
- Resources(resource_id, name, environment, owner, region, kind)
- Incidents(incident_id, resource_id, status, category)

Return each lab resource's ID, name, and count of open incidents, including resources with zero open incidents. Order by resource_id. Explain your join and filtering choices.

Describe how you would safely insert a resource name supplied by an API. Do not concatenate untrusted values into SQL.

## 3. HTTP reliability — 10 minutes
A local inventory API times out on one request, returns malformed JSON on another, and returns 429 on a third.

Describe timeout selection, which failures you would retry, retry bounds, treatment of Retry-After, and what happens if page 2 fails after page 1 succeeded. Explain why 401, 403, and a DNS failure require different investigation.

## 4. Git and Linux investigation — 10 minutes
Describe a small change through branch, diff review, test, commit, and draft PR. Explain how you would undo your own incorrect change without overwriting someone else's work.

For a Linux service that cannot read a configuration file, name the evidence and commands you would inspect before changing permissions. Explain the risk of solving every problem with administrator privileges.

## 5. Azure and architecture — 10 minutes
An application can resolve a storage endpoint and establish TLS, but reading a blob returns 403. What identity, data-role, network-policy, and scope evidence would you inspect? What would you avoid assuming?

Given a small Bicep deployment with parameters and an existing storage account reference, explain deployment scope, dependencies, proposed changes, and potential charges. No Azure execution is required.

## Review rubric
| Evidence | Meaning | Next activity |
| --- | --- | --- |
| Explains and changes a correct solution independently | Demonstrated for this task | Skip introductory repetition; try a harder variant |
| Correct with documentation or a small hint | Developing | One targeted exercise, then a changed-input check |
| Follows a supplied solution but cannot modify it | Guided | Short concept lesson and a smaller independent attempt |
| No attempt or no usable evidence | Unverified | Start with the relevant foundation; do not infer inability |

Do not average these tasks into a fabricated professional proficiency score. Record the actual work, assistance, errors, and next action.

## Evidence note
- Date:
- Source commit:
- Time spent:
- Task:
- Assistance level:
- Result and failing example:
- Explanation:
- Next action:
