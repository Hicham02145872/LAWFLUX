import { useState, useSyncExternalStore, type FormEvent } from 'react'
import { Link, Navigate, NavLink, Outlet, useLocation, useNavigate, useRoutes } from 'react-router'
import { dossierRoutes } from '../features/dossiers/routes'
import { documentRoutes } from '../features/documents-facturation/routes'
import { DiagnosticPage } from '../features/system/DiagnosticPage'
import { LoginPage, LoginCallbackPage } from '../features/system/LoginPage'
import { getProfile, signOut, subscribeToAuth } from '../features/system/auth'
import { Page, PendingPage } from '../shared/Page'

const links = [
  ['/tableau-de-bord', 'Tableau de bord'],
  ['/clients', 'Clients'],
  ['/dossiers', 'Dossiers'],
  ['/taches', 'Tâches'],
  ['/temps', 'Temps'],
  ['/factures', 'Factures'],
  ['/portail/dossiers', 'Portail client'],
  ['/diagnostic', 'Diagnostic'],
] as const

const navSymbols: Record<string, string> = {
  '/tableau-de-bord': '▦', '/clients': '♙', '/dossiers': '▤', '/taches': '☑',
  '/temps': '◷', '/factures': '▣', '/portail/dossiers': '▤', '/diagnostic': '◇',
}

function HomeRedirect() {
  const profile = useSyncExternalStore(subscribeToAuth, getProfile)
  return <Navigate to={profile?.roles.includes('client') ? '/portail/dossiers' : '/tableau-de-bord'} replace />
}

function Layout() {
  const location = useLocation()
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const profile = useSyncExternalStore(subscribeToAuth, getProfile)
  const publicPage = location.pathname === '/connexion' || location.pathname === '/connexion/retour'
    || location.pathname === '/diagnostic'
  if (!profile && !publicPage) return <Navigate to="/connexion" state={{ from: location.pathname + location.search }} replace />
  if (publicPage) return <main id="contenu" className="public-content" tabIndex={-1}><Outlet /></main>
  const client = profile?.roles.includes('client') ?? false
  if (client && location.pathname !== '/' && !location.pathname.startsWith('/portail/dossiers')) return <Navigate to="/portail/dossiers" replace />
  const currentSection = links.find(([path]) => location.pathname.startsWith(path))?.[1] ?? 'LAWFLUX'
  function searchCases(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    navigate(`/dossiers?search=${encodeURIComponent(query.trim())}`)
  }
  return (
    <div className={`app-frame${client ? ' app-frame--client' : ''}`}>
      <a className="skip-link" href="#contenu">Aller au contenu</a>
      <aside className="app-sidebar">
        <Link className="brand" to="/"><span className="brand-mark" aria-hidden="true">⚖</span><span className="brand-word">LAWFLUX<small>JURIS MAROC</small></span></Link>
        <div className="sidebar-context"><span>{client ? 'Espace client sécurisé' : 'Cabinet juridique'}</span><strong>{profile?.username ?? profile?.email ?? 'Mon compte'}</strong></div>
        <nav aria-label="Navigation principale">
          {links.filter(([path]) => client ? path === '/portail/dossiers' : path !== '/portail/dossiers')
            .map(([path, label]) => <NavLink key={path} to={path}><span className="nav-symbol" aria-hidden="true">{navSymbols[path]}</span>{client ? 'Mes dossiers' : label}</NavLink>)}
        </nav>
        <p className="sidebar-note">{client ? 'Vos dossiers et pièces partagées, selon vos autorisations.' : 'Espace de travail du cabinet'}</p>
        <div className="sidebar-account"><strong>{profile?.username ?? profile?.email ?? 'Mon compte'}</strong>
          <button type="button" onClick={signOut}>Se déconnecter</button></div>
      </aside>
      <div className="app-workspace">
        <header className="app-topbar"><div className="topbar-location"><span>{client ? 'Portail client' : 'Cabinet'}</span><strong>{currentSection}</strong></div>
          {!client && <form className="topbar-search" role="search" onSubmit={searchCases}><label className="sr-only" htmlFor="global-case-search">Rechercher un dossier</label><input id="global-case-search" type="search" placeholder="Rechercher un dossier…" value={query} onChange={event => setQuery(event.target.value)} /><button type="submit" aria-label="Rechercher">⌕</button></form>}
          <div className="topbar-actions">{!client && <><Link to="/dossiers/nouveau" className="topbar-primary">+ Nouveau dossier</Link><Link to="/taches/nouvelle" className="topbar-secondary">+ Nouvelle tâche</Link></>}<span className="topbar-avatar" title={profile?.username ?? profile?.email ?? ''}>{(profile?.username ?? profile?.email ?? 'M').charAt(0).toUpperCase()}</span></div>
        </header>
        <main id="contenu" className="app-content" tabIndex={-1}><Outlet /></main>
      </div>
    </div>
  )
}

export function App() {
  return useRoutes([{
    element: <Layout />,
    children: [
      { index: true, element: <HomeRedirect /> },
      ...dossierRoutes,
      ...documentRoutes,
      { path: 'diagnostic', element: <DiagnosticPage /> },
      { path: 'connexion', element: <LoginPage /> },
      { path: 'connexion/retour', element: <LoginCallbackPage /> },
      { path: 'notifications', element: <PendingPage title="Notifications" /> },
      { path: 'parametres/cabinet', element: <PendingPage title="Cabinet" /> },
      { path: 'parametres/membres', element: <PendingPage title="Membres" /> },
      { path: 'parametres/securite', element: <PendingPage title="Sécurité" /> },
      { path: 'temps/minuteur', element: <PendingPage title="Minuteur" /> },
      { path: 'factures/:id/correction', element: <PendingPage title="Correction de facture" /> },
      { path: '*', element: <Page title="Page introuvable"><Link to="/">Retour à l’accueil</Link></Page> },
    ],
  }])
}
