export const BANK_VERSION='remediation-additions-2026-10-28-v1';
const c=(domain,skill)=>({domain,skill});
export const additions=[
 {id:'aci-retry-01',familyId:'aci-restart-policy',variantId:'failed-batch-retry',type:'single',
  caseTitle:'Batch recovery',exhibit:'A batch container normally exits with code 0. Failed executions must be restarted. Successful executions must not restart. The application tolerates repeated execution.',
  prompt:'Which ACI restart policy expresses the required behavior?',options:['Always','OnFailure','Never'],correct:[1],components:[c('compute','containers.aci-restart')],
  explanation:'OnFailure restarts failed executions without restarting successful exits. Always also restarts successful exits. Never is unsuitable for the explicit failure-retry requirement; current Microsoft guidance also qualifies platform restart behavior after some nonzero exits.',
  references:['https://learn.microsoft.com/en-us/azure/container-instances/container-instances-restart-policy']},
 {id:'aca-limits-01',familyId:'aca-replica-limits',variantId:'warm-one-cap-four',type:'dropdown',
  caseTitle:'API capacity limits',exhibit:'An existing Container App has working HTTP ingress and scaling. At least one replica must remain warm. Use the lowest idle capacity that meets the warm requirement. Configure the ceiling for normal autoscaling to four replicas. Exclude temporary extra replicas during platform maintenance or upgrades.',
  prompt:'Complete the scaling limits. Each field is one scored component.',
  fields:[{label:'Minimum replicas',options:['0','1','4']},{label:'Maximum replicas',options:['1','4','10']}],solutions:[['1','4']],components:[c('compute','containers.minimum-replicas'),c('compute','containers.maximum-replicas')],
  explanation:'A minimum of one expresses the warm-replica floor; zero permits scaling to zero. A maximum of four configures the normal autoscaling ceiling while allowing scale-out. Platform maintenance or upgrades can temporarily prewarm extra replicas. Setting the maximum to one prevents intended growth; ten exceeds the configured requirement.',
  references:['https://learn.microsoft.com/en-us/azure/container-apps/scale-app']},
 {id:'bicep-existing-01',familyId:'bicep-existing-resource-scope',variantId:'shared-group-notfound',type:'dropdown',
  caseTitle:'Existing account reference',exhibit:'A resource-group deployment targets rg-app. Storage account archive01 already exists in rg-shared in the same subscription. The account must not be redeployed. The current existing declaration omits scope and fails with NotFound. Permissions are sufficient.',
  prompt:'Choose the reference repair and the expected effect.',
  fields:[{label:'Reference scope',options:['resourceGroup(\'rg-shared\')','resourceGroup(\'rg-app\')','Remove existing and create in rg-app']},{label:'Effect',options:['Reference archive01 without redeploying it','Move archive01 to rg-app','Create a duplicate account']}],
  solutions:[["resourceGroup('rg-shared')",'Reference archive01 without redeploying it']],components:[c('compute','bicep.existing-scope'),c('compute','bicep.existing-behavior')],
  explanation:'The omitted scope resolves against the deployment group. Set the existing reference to rg-shared and retain archive01 as the name. Existing references do not redeploy or move resources; changing to a creation declaration violates the requirement.',
  references:['https://learn.microsoft.com/en-us/azure/azure-resource-manager/bicep/existing-resource']},
 {id:'backup-restore-01',familyId:'backup-restore-preserve-original',variantId:'new-vm-validation',type:'multi',required:2,
  caseTitle:'Recovery rehearsal',exhibit:'A supported Azure VM has a valid recovery point before corruption. Rehearsal must preserve the original VM and avoid network conflicts. All restoration prerequisites are met.',
  prompt:'Select TWO actions for the rehearsal.',options:['Replace the original VM disks using the recovery point','Create a new VM from the recovery point in the selected isolated VNet','Verify recovered files and application behavior on the restored VM','Delete the original VM before restoring'],correct:[1,2],components:[c('monitoring','backup.restore-option'),c('monitoring','backup.validation')],
  explanation:'Create-new-VM restores a separate workload and permits selecting its VNet. Isolation satisfies the case requirement. Validate the recovered data and application, not just job status. Replace-existing changes the original VM; deleting it violates preservation.',
  references:['https://learn.microsoft.com/en-us/azure/backup/backup-azure-arm-restore-vms']}
];

