import type { RouteObject } from 'react-router'
import { CaseAccessPage } from './CaseAccessPage'
import { CasePage, CasesPage, ClientFormPage, ClientsPage, CommentsPage, DashboardPage, HistoryPage, NewTaskPage, TasksPage } from './WorkPages'

export const dossierRoutes: RouteObject[] = [
  { path: 'tableau-de-bord', element: <DashboardPage /> },
  { path: 'clients', element: <ClientsPage /> },
  { path: 'clients/nouveau', element: <ClientFormPage /> },
  { path: 'clients/:id', element: <ClientFormPage /> },
  { path: 'dossiers', element: <CasesPage /> },
  { path: 'dossiers/nouveau', element: <CasePage create /> },
  { path: 'dossiers/:id', element: <CasePage /> },
  { path: 'dossiers/:id/acces', element: <CaseAccessPage /> },
  { path: 'dossiers/:id/historique', element: <HistoryPage /> },
  { path: 'dossiers/:id/commentaires', element: <CommentsPage /> },
  { path: 'portail/dossiers', element: <CasesPage portal /> },
  { path: 'portail/dossiers/:id', element: <CasePage portal /> },
  { path: 'portail/dossiers/:id/commentaires', element: <CommentsPage portal /> },
  { path: 'taches', element: <TasksPage /> },
  { path: 'taches/nouvelle', element: <NewTaskPage /> },
  { path: 'taches/:id', element: <NewTaskPage /> },
]
