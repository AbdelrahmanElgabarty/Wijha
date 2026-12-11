import { api } from '@/lib/api';
import type { BodyOf, paths, QueryOf, ResponseOf } from './types';

export const adminAccountsPath = '/api/admin/accounts';
export type Account = ResponseOf<typeof adminAccountsPath>['items'][number];
export type AccountFilters = Pick<QueryOf<typeof adminAccountsPath>, 'search' | 'role' | 'status'>;
export type PasswordReset = ResponseOf<'/api/admin/users/{id}/reset-password', 'post'>;

export function suspendAccount(id: string) {
  return api<ResponseOf<'/api/admin/accounts/{id}/suspend', 'patch'>>(
    `${adminAccountsPath}/${encodeURIComponent(id)}/suspend`, { method: 'PATCH' },
  );
}

export function reactivateAccount(id: string) {
  return api<ResponseOf<'/api/admin/accounts/{id}/reactivate', 'patch'>>(
    `${adminAccountsPath}/${encodeURIComponent(id)}/reactivate`, { method: 'PATCH' },
  );
}

export function resetAccountPassword(id: string) {
  return api<PasswordReset>(`/api/admin/users/${encodeURIComponent(id)}/reset-password`, {
    method: 'POST',
  });
}

export const adminProvidersPath = '/api/admin/providers';
export type Provider = ResponseOf<typeof adminProvidersPath>['items'][number];
export type ProviderQuery = QueryOf<typeof adminProvidersPath>;
export type CreateModeratorBody = BodyOf<'/api/admin/moderators', 'post'>;
export type CreatedModerator = ResponseOf<'/api/admin/moderators', 'post'>;

export function createModerator(body: CreateModeratorBody): Promise<CreatedModerator> {
  return api('/api/admin/moderators', { method: 'POST', body });
}

export const adminBookingsPath = '/api/admin/bookings';
export type AdminBooking = ResponseOf<typeof adminBookingsPath>['items'][number];
export type BookingFilters = Pick<QueryOf<typeof adminBookingsPath>, 'type' | 'status' | 'dateFrom' | 'dateTo'>;
export type ProviderType = ProviderQuery['type'];

export const adminReportsPath = '/api/admin/reports';
export type AdminReport = ResponseOf<typeof adminReportsPath>['items'][number];
export type ReportResolution = BodyOf<'/api/admin/reports/{id}', 'patch'>['resolution'];

export function resolveReport(id: string, resolution: ReportResolution) {
  return api<ResponseOf<'/api/admin/reports/{id}', 'patch'>>(
    `${adminReportsPath}/${encodeURIComponent(id)}`, { method: 'PATCH', body: { resolution } },
  );
}

export const adminAuditLogsPath = '/api/admin/audit-logs';
export type AuditLogEntry = ResponseOf<typeof adminAuditLogsPath>['items'][number];

export function deactivateProvider(type: ProviderType, id: string): Promise<ResponseOf<'/api/admin/providers/{type}/{id}/deactivate', 'patch'>> {
  return api(`${adminProvidersPath}/${type}/${encodeURIComponent(id)}/deactivate`, { method: 'PATCH' });
}

export function reactivateProvider(type: ProviderType, id: string): Promise<ResponseOf<'/api/admin/providers/{type}/{id}/reactivate', 'patch'>> {
  return api(`${adminProvidersPath}/${type}/${encodeURIComponent(id)}/reactivate`, { method: 'PATCH' });
}

/** GEN-10 (row 30): content an admin can delete directly, without a report. */
export type AdminContentType = paths['/api/admin/content/{type}/{id}']['delete']['parameters']['path']['type'];

export function deleteContent(type: AdminContentType, id: string, signal?: AbortSignal): Promise<void> {
  return api<void>(`/api/admin/content/${type}/${encodeURIComponent(id)}`, { method: 'DELETE', signal });
}

/** GEN-10: hide content directly, through the same backend path as resolving a report with HIDE. */
export function hideContent(type: AdminContentType, id: string): Promise<void> {
  return api<void>(`/api/admin/content/${type}/${encodeURIComponent(id)}/hide`, { method: 'POST' });
}
