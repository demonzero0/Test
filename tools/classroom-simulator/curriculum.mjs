export const CURRICULUM_VERSION = 'cloud-ai-pilot-2026-11-28-1';
export const POLICY_VERSION = 'mastery-800-practical-explanation-1';
export const FOUNDATION_DOMAIN = 'engineering';
const notion = id => 'https://www.notion.so/' + id;
export const CURRICULUM = [
  {
    id: 'azure-storage-access', title: 'Azure — Storage access and private networking',
    track: 'Azure administration', phase: 0, minutes: 25, implemented: true,
    lessonUrl: notion('4262e77e177a816e8803c14cf6e29f60'),
    resources: [
      {title: 'Lab 03 — Storage and private endpoint', url: notion('4262e77e177a816e8803c14cf6e29f60')},
      {title: 'Lab 04 — Managed identity and least privilege', url: notion('4262e77e177a811891e6cb5c3da99c00')}
    ],
    prerequisites: [], objectives: ['azure.data-authorization', 'azure.private-networking'],
    objectiveNames: {'azure.data-authorization': 'Choose scoped Blob data access', 'azure.private-networking': 'Separate DNS, connectivity and authorization'},
    criticalQuestionIds: ['storage-scope', 'storage-secret'],
    practical: {
      type: 'azure-diagnosis',
      instructions: 'Use a synthetic case. An app reaches a private Blob endpoint but gets AuthorizationPermissionMismatch. Its managed identity has Reader on the resource group. State the likely layer and minimum container-scoped role. For the changed case, DNS resolves the public endpoint although public access is disabled: give the DNS/network check and explain why more RBAC will not repair it. Record permitted and denied operations or the limits of an offline analysis. Do not create resources or spend money for this checkpoint.',
      requiredChecks: ['authorization-layer', 'least-privilege', 'private-dns', 'changed-constraint', 'safe-operations'],
      checkNames: {'authorization-layer': 'Diagnose data authorization', 'least-privilege': 'Choose container-scoped minimum access', 'private-dns': 'Diagnose the private DNS path', 'changed-constraint': 'Solve the changed case independently', 'safe-operations': 'Protect credentials and require approval for operational changes'},
      changedPrompt: 'Now require read and upload, but deny container deletion and account management. Explain which operations the standard role grants, where it is too broad, and how you would validate a more restrictive design.',
      expectedReview: 'A mentor checks the evidence, independent reasoning and changed case. No cloud execution is required; offline reasoning remains labeled offline.'
    }
  },
  {
    id: 'operations-inventory', title: 'Module 1 — Operations Inventory and Reporting',
    track: 'Engineering foundations', phase: 1, minutes: 35, implemented: true,
    lessonUrl: notion('4262e77e177a81558336ef856c412c01'),
    resources: [{title: 'Module 1 lessons and synthetic fixtures', url: notion('4262e77e177a81558336ef856c412c01')}],
    prerequisites: [], objectives: ['engineering.transform', 'engineering.reliability', 'engineering.sql', 'engineering.api'],
    objectiveNames: {'engineering.transform': 'Transform records without mutation', 'engineering.reliability': 'Validate data and test failure behavior', 'engineering.sql': 'Report zero-count resources correctly', 'engineering.api': 'Collect complete paginated snapshots'},
    criticalQuestionIds: ['inventory-logs', 'inventory-sql-parameters'],
    practical: {
      type: 'inventory-report',
      instructions: 'Complete Module 1 using its existing nine resource and eight incident fixtures. Supply the actual missing-owner names and zero-inclusive open-incident report. Link a sanitized commit and test output. Explain repeated import, transaction rollback, invalid JSON, pagination loops and bounded retries. A correct pasted report is only an output check; a mentor must inspect the implementation and your changed-input explanation.',
      requiredChecks: ['transformation', 'failure-tests', 'sql-zero-counts', 'atomic-refresh', 'api-pagination', 'safe-configuration', 'independent-change'],
      checkNames: {'transformation': 'Correct transformation and unchanged inputs', 'failure-tests': 'Meaningful tests for invalid and empty data', 'sql-zero-counts': 'Parameterized, zero-inclusive SQL report', 'atomic-refresh': 'Repeated import and rollback preserve a complete snapshot', 'api-pagination': 'Bounded pagination, timeout and retry behavior', 'safe-configuration': 'No secrets, safe logging and loopback development', 'independent-change': 'Modify or debug the service independently'},
      changedPrompt: 'Change the filter to accept an allowed set of environments and group missing-owner resources by region. Preserve order within each region, reject a non-string non-null owner, and show a failure test for the old behavior.',
      expectedReview: 'A mentor reviews the linked code and tests, then records independent explanation and changed-input performance.'
    }
  },
  {
    id: 'azure-storage-investigation', title: 'Azure — Independent storage investigation',
    track: 'Azure administration', phase: 0, minutes: 25, implemented: false,
    lessonUrl: notion('4262e77e177a816e8803c14cf6e29f60'), resources: [],
    prerequisites: ['azure-storage-access'], objectives: ['azure.storage-investigation'],
    objectiveNames: {'azure.storage-investigation': 'Investigate an unfamiliar storage incident'}
  },
  {
    id: 'model-integration', title: 'Module 2 — Reliable model integration',
    track: 'AI application engineering', phase: 2, minutes: 30, implemented: false,
    lessonUrl: notion('4262e77e177a81eaa0efd4c925bb1341'), resources: [],
    prerequisites: ['operations-inventory'], objectives: ['ai.structured-integration'],
    objectiveNames: {'ai.structured-integration': 'Validate structured model responses and failures'}
  }
];
export function checkpoint(id, catalog = CURRICULUM) {
  const item = catalog.find(c => c.id === id);
  if (!item) throw new Error('Unknown checkpoint');
  return item;
}
export function publicCatalog(catalog = CURRICULUM) {
  return catalog.map(({criticalQuestionIds, ...item}) => structuredClone(item));
}
