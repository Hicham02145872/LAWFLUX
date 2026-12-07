import { ApiError } from '../../shared/api'
import { authorizedFetch } from '../system/auth'
import type { DocumentItem } from '../documents-facturation/documents/types'

export type Client = { id: string; name: string; email: string | null; phone: string | null; clientType: 'UNSPECIFIED' | 'COMPANY' | 'PERSON';
  ice: string | null; registrationNumber: string | null; taxNumber: string | null; address: string | null; city: string | null;
  representativeName: string | null; archivedAt: string | null }
export type Case = { id: string; title: string; description: string; status: string; clientId: string; clientName: string | null; createdAt: string }
export type PageSlice<T> = { page: number; pageSize: number; hasNext: boolean; items: T[] }
export type PortalSummary = { dossier: Case; documents: DocumentItem[]; documentsAvailable: boolean }
export type Task = { id: string; caseId: string; caseStatus: string; title: string; description: string; dueAt: string | null; completedAt: string | null; assigneeId: string; assigneeName: string; priority: string; overdue: boolean }
export type Comment = { id: string; authorId: string; authorName: string; body: string; visibility: 'INTERNAL' | 'SHARED'; createdAt: string }
export type History = { actorId: string; actorName: string; eventType: string; details: string; createdAt: string }

export async function workRequest<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const response = await authorizedFetch(`/api${path}`, {
    method,
    headers: { Accept: 'application/json', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!response.ok) throw new ApiError(response.status, response.headers.get('X-Correlation-Id'))
  const text = await response.text()
  return text ? JSON.parse(text) as T : undefined as T
}
