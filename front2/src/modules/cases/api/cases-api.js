import { requestJson } from '@/shared/api/http-client';

export const getCaseWorkspace = (caseId) => requestJson(`/cases/${caseId}/workspace`);

export const overrideVisibleState = (caseId, domain, stateCode, reason) => requestJson(`/cases/${caseId}/visible-states`, {
  method: 'PUT',
  body: JSON.stringify({ domain, stateCode, reason }),
});

export const listCases = (params = {}) => {
  const searchParams = new URLSearchParams();
  const stringFilters = [
    'q',
    'folderStatus',
    'openedFrom',
    'openedTo',
    'paidFrom',
    'paidTo',
    'caseTypeCode',
    'opinionCode',
    'managerCode',
    'visibleTramiteState',
    'visibleRepairState',
    'paymentStateCode',
  ];

  if (params.page != null) searchParams.set('page', String(params.page));
  if (params.size != null) searchParams.set('size', String(params.size));
  stringFilters.forEach((key) => {
    if (params[key]) searchParams.set(key, params[key]);
  });
  if (params.branchId != null) searchParams.set('branchId', params.branchId);
  if (params.companyId != null) searchParams.set('companyId', params.companyId);
  if (typeof params.hasPendingTasks === 'boolean') searchParams.set('hasPendingTasks', String(params.hasPendingTasks));
  if (params.pendingTaskAssignedUserId != null) searchParams.set('pendingTaskAssignedUserId', String(params.pendingTaskAssignedUserId));
  const qs = searchParams.toString();
  return requestJson(`/cases${qs ? `?${qs}` : ''}`);
};

export const updateCase = (caseId, payload) => requestJson(`/cases/${caseId}`, {
  method: 'PUT',
  body: JSON.stringify(payload),
});

export const deleteCase = (caseId, reason) => requestJson(`/cases/${caseId}`, {
  method: 'DELETE',
  body: JSON.stringify({ reason }),
});

export const searchReferenciadores = (q) => requestJson(`/referenciadores?q=${encodeURIComponent(q)}`);

export const createReferenciador = (data) => requestJson('/referenciadores', {
  method: 'POST',
  body: JSON.stringify(data),
});
