import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { Page } from '../../shared/Page'
import { useDocuments } from '../documents-facturation/documents/useDocuments'
import { authorizedFetch, getProfile } from '../system/auth'
import { workRequest, type Case, type Client, type Comment, type History, type Task } from './workApi'

function useLoad<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(Boolean(path))
  const request = useRef(0)
  const reload = async () => {
    if (!path) return
    const current = ++request.current
    setLoading(true)
    setError('')
    try {
      const result = await workRequest<T>(path)
      if (current === request.current) setData(result)
    } catch (e) {
      if (current === request.current) setError(String(e))
    } finally {
      if (current === request.current) setLoading(false)
    }
  }
  useEffect(() => {
    setData(null)
    if (path) void reload()
    else setLoading(false)
    return () => { request.current++ }
  }, [path])
  return { data, error, loading, reload }
}

function Message({ error }: { error: string }) { return error ? <p role="alert">{error}</p> : null }
function DateText({ value }: { value: string | null }) { return value ? <>{new Date(value).toLocaleString('fr')}</> : <>—</> }
function historyLabel(event: string) {
  return ({ CREATED: 'Dossier créé', UPDATED: 'Dossier modifié', ARCHIVED: 'Dossier archivé' } as Record<string, string>)[event] ?? event
}
function Field({ label, value, onChange, required = false }: { label: string; value: string; onChange: (v: string) => void; required?: boolean }) {
  return <label>{label}<input value={value} required={required} onChange={e => onChange(e.target.value)} /></label>
}
function Actions({ children }: { children: ReactNode }) { return <div className="work-actions">{children}</div> }

function SharedDocuments({ caseId }: { caseId: string | undefined }) {
  const { documents, loading, error } = useDocuments(caseId)
  const [downloadError, setDownloadError] = useState('')
  async function download(id: string, name: string) {
    try {
      const response = await authorizedFetch(`/api/documents/${encodeURIComponent(id)}/telechargement`)
      if (!response.ok) throw new Error(`Téléchargement refusé (${response.status}).`)
      const url = URL.createObjectURL(await response.blob())
      const link = document.createElement('a')
      link.href = url
      link.download = name
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
    } catch (e) { setDownloadError(String(e)) }
  }
  return <section><h2>Pièces partagées</h2>{loading && <p>Chargement…</p>}
    <Message error={error || downloadError} />
    {!loading && !error && documents.length === 0 && <p>Aucune pièce partagée.</p>}
    <ul>{documents.map(d => <li key={d.id}>{d.name} · {d.type}{' '}
      <button onClick={() => void download(d.id, d.name)}>Télécharger</button></li>)}</ul></section>
}

export function ClientsPage() {
  const [page, setPage] = useState(0)
  const { data, error, loading, reload } = useLoad<Client[]>(`/clients?page=${page}`)
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const selected = data?.find(c => c.id === selectedId) ?? data?.[0]
  async function archive(id: string) {
    setBusy(true)
    try { await workRequest(`/clients/${id}/archiver`, 'POST'); await reload() }
    catch (e) { setActionError(String(e)) }
    finally { setBusy(false) }
  }
  return <Page title="Clients"><p><Link to="/clients/nouveau">Créer un client</Link></p><Message error={error || actionError} />
    {loading ? <p>Chargement…</p> : data === null ? null : data.length === 0 ? <p>Aucun client.</p> : <div className="work-detail-layout"><table className="work-table"><thead>
      <tr><th>Nom</th><th>Coordonnées</th><th>État</th><th>Action</th></tr></thead>
      <tbody>{data.map(c => <tr key={c.id}><td><Link to={`/clients/${c.id}`}>{c.name}</Link></td>
        <td>{c.email || '—'} · {c.phone || '—'}</td><td>{c.archivedAt ? 'Archivé' : 'Actif'}</td>
        <td><button type="button" onClick={() => setSelectedId(c.id)}>Aperçu</button></td></tr>)}</tbody></table>
      {selected && <aside className="work-aside" aria-label="Aperçu du client"><h2>{selected.name}</h2>
        <dl><dt>État</dt><dd>{selected.archivedAt ? 'Archivé' : 'Actif'}</dd>
          <dt>Courriel</dt><dd>{selected.email || '—'}</dd><dt>Téléphone</dt><dd>{selected.phone || '—'}</dd></dl>
        <Actions><Link to={`/clients/${selected.id}`}>Ouvrir la fiche</Link>
          {!selected.archivedAt && <button disabled={busy} onClick={() => void archive(selected.id)}>Archiver</button>}</Actions>
      </aside>}</div>}
    <Actions><button disabled={page === 0} onClick={() => setPage(page - 1)}>Précédent</button><span>Page {page + 1}</span>
      <button disabled={!data || data.length < 50} onClick={() => setPage(page + 1)}>Suivant</button></Actions></Page>
}

export function ClientFormPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { data, error } = useLoad<Client>(id ? `/clients/${id}` : null)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [submitError, setSubmitError] = useState('')
  useEffect(() => { if (id && data) { setName(data.name); setEmail(data.email ?? ''); setPhone(data.phone ?? '') } }, [id, data])
  async function save(e: FormEvent) {
    e.preventDefault()
    try {
      const result = await workRequest<{ id: string } | void>(id ? `/clients/${id}` : '/clients', id ? 'PUT' : 'POST', { name, email, phone })
      navigate(`/clients/${id || result?.id}`)
    } catch (e) { setSubmitError(String(e)) }
  }
  return <Page title={id ? 'Fiche client' : 'Nouveau client'}><p><Link to="/clients">Retour aux clients</Link></p>
    <Message error={id ? error : ''} /><Message error={submitError} />
    <div className="work-detail-layout"><form onSubmit={save} className="work-form work-panel">
      <section className="work-form-section"><h2>Identification</h2>
        <Field label="Nom du client" value={name} onChange={setName} required /></section>
      <section className="work-form-section"><h2>Coordonnées</h2>
        <Field label="Courriel" value={email} onChange={setEmail} />
        <Field label="Téléphone" value={phone} onChange={setPhone} /></section>
      {!data?.archivedAt && <button>Enregistrer</button>}
    </form><aside className="work-aside" aria-label="Résumé du client">
      <h2>Résumé du client</h2><strong>{name || 'Nouveau client'}</strong>
      <dl><dt>État</dt><dd>{data?.archivedAt ? 'Archivé' : 'Actif'}</dd>
        <dt>Courriel</dt><dd>{email || '—'}</dd><dt>Téléphone</dt><dd>{phone || '—'}</dd></dl>
    </aside></div></Page>
}

export function CasesPage({ portal = false }: { portal?: boolean }) {
  const manager = getProfile()?.roles.includes('cabinet_manager') ?? false
  const [params, setParams] = useSearchParams()
  const search = params.get('search') ?? ''
  const status = params.get('status') ?? ''
  const page = Math.max(0, Number(params.get('page') || 0) || 0)
  const path = `${portal ? '/portail/dossiers' : '/dossiers'}?${new URLSearchParams({ search, status, page: String(page) })}`
  const { data, error, loading } = useLoad<Case[]>(path)
  return <Page title={portal ? 'Mes dossiers' : 'Dossiers'}>
    {!portal && <Actions>{manager && <Link to="/dossiers/nouveau">Créer un dossier</Link>}
      <input aria-label="Rechercher un dossier" placeholder="Rechercher" value={search} onChange={e => setParams({ search: e.target.value, status, page: '0' })} />
      <select aria-label="Statut" value={status} onChange={e => setParams({ search, status: e.target.value, page: '0' })}>
        <option value="">Tous les statuts</option><option value="OPEN">Ouvert</option><option value="IN_PROGRESS">En cours</option><option value="CLOSED">Clos</option><option value="ARCHIVED">Archivé</option>
      </select><button type="button" onClick={() => setParams({})} disabled={!search && !status && page === 0}>Réinitialiser</button></Actions>}
    <Message error={error} />{loading ? <p>Chargement…</p> : data === null ? null : data.length === 0 ? <p>Aucun dossier.</p> :
      <table className="work-table"><thead><tr><th>Dossier</th>{!portal && <th>Client</th>}<th>Statut</th><th>Ouverture</th></tr></thead>
        <tbody>{data.map(c => <tr key={c.id}><td><Link to={`${portal ? '/portail' : ''}/dossiers/${c.id}`}>{c.title}</Link></td>
          {!portal && <td>{c.clientName || '—'}</td>}<td>{c.status}</td><td><DateText value={c.createdAt} /></td></tr>)}</tbody></table>}
    <Actions><button disabled={page === 0} onClick={() => setParams({ search, status, page: String(page - 1) })}>Précédent</button>
      <span>Page {page + 1}</span><button disabled={!data || data.length < 50} onClick={() => setParams({ search, status, page: String(page + 1) })}>Suivant</button></Actions>
  </Page>
}

export function CasePage({ portal = false, create = false }: { portal?: boolean; create?: boolean }) {
  const manager = getProfile()?.roles.includes('cabinet_manager') ?? false
  const { id } = useParams()
  const navigate = useNavigate()
  const { data, error, loading, reload } = useLoad<Case>(id ? `${portal ? '/portail' : ''}/dossiers/${id}` : null)
  const { data: clients } = useLoad<Client[]>(!portal && manager ? '/clients' : null)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [clientId, setClientId] = useState('')
  const [status, setStatus] = useState('OPEN')
  const [submitError, setSubmitError] = useState('')
  useEffect(() => { if (data && id) { setTitle(data.title); setDescription(data.description); setClientId(data.clientId); setStatus(data.status) } }, [data, id])
  async function save(e: FormEvent) {
    e.preventDefault()
    try {
      const result = await workRequest<{ id: string } | void>(id ? `/dossiers/${id}` : '/dossiers', id ? 'PUT' : 'POST', { title, description, clientId, status })
      if (id) await reload(); else navigate(`/dossiers/${result?.id}`)
    } catch (e) { setSubmitError(String(e)) }
  }
  async function archive() {
    try { await workRequest(`/dossiers/${id}/archiver`, 'POST'); await reload() } catch (e) { setSubmitError(String(e)) }
  }
  return <Page title={create ? 'Nouveau dossier' : portal ? data?.title || 'Dossier' : 'Fiche dossier'}>
    <Message error={id ? error : ''} /><Message error={submitError} />
    {portal ? loading ? <p>Chargement…</p> : data ? <><p>{data.description || 'Aucune description.'}</p><p>Statut · {data.status}</p><SharedDocuments caseId={id} />
      <Link to={`/portail/dossiers/${id}/commentaires`}>Commentaires</Link></> : null :
      <>{manager ? <div className="work-detail-layout"><form onSubmit={save} className="work-form work-panel">
        <section className="work-form-section"><h2>Informations générales</h2>
          <Field label="Titre du dossier" value={title} onChange={setTitle} required />
          <label>Client<select required value={clientId} onChange={e => setClientId(e.target.value)}><option value="">Choisir</option>
            {clients?.filter(c => !c.archivedAt || c.id === clientId).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label></section>
        <section className="work-form-section"><h2>Suivi du dossier</h2>
          <label>Description<textarea value={description} onChange={e => setDescription(e.target.value)} /></label>
          {id && <label>Statut<select value={status} onChange={e => setStatus(e.target.value)}><option value="OPEN">Ouvert</option><option value="IN_PROGRESS">En cours</option><option value="CLOSED">Clos</option></select></label>}</section>
        <button>Enregistrer</button></form><aside className="work-aside" aria-label="Résumé du dossier">
          <h2>Résumé du dossier</h2><strong>{title || 'Nouveau dossier'}</strong>
          <dl><dt>Client</dt><dd>{clients?.find(c => c.id === clientId)?.name ?? data?.clientName ?? 'À choisir'}</dd>
            <dt>Statut</dt><dd>{status}</dd>{id && <><dt>Référence</dt><dd>{id.slice(0, 8).toUpperCase()}</dd></>}</dl>
        </aside></div> : <><p>{data?.description}</p><p>Statut · {data?.status}</p></>}
        {id && <Actions>{manager && <Link to={`/dossiers/${id}/acces`}>Accès</Link>}<Link to={`/dossiers/${id}/historique`}>Historique</Link>
          <Link to={`/dossiers/${id}/commentaires`}>Commentaires</Link>{manager && <button onClick={() => void archive()}>Archiver</button>}</Actions>}</>}
  </Page>
}

export function HistoryPage() {
  const { id } = useParams()
  const [page, setPage] = useState(0)
  const { data, error, loading } = useLoad<History[]>(`/dossiers/${id}/historique?page=${page}`)
  return <Page title="Historique du dossier"><Message error={error} />{loading && <p>Chargement…</p>}
    {!loading && data?.length === 0 && <p>Aucun événement.</p>}<ul>{data?.map((item, i) => <li key={i}>
    {historyLabel(item.eventType)} · <DateText value={item.createdAt} /> · {item.actorName}</li>)}</ul>
    <Actions><button disabled={page === 0} onClick={() => setPage(page - 1)}>Précédent</button><span>Page {page + 1}</span>
      <button disabled={!data || data.length < 50} onClick={() => setPage(page + 1)}>Suivant</button></Actions></Page>
}

export function CommentsPage({ portal = false }: { portal?: boolean }) {
  const { id } = useParams()
  const { data, error, loading, reload } = useLoad<Comment[]>(`/dossiers/${id}/commentaires`)
  const [body, setBody] = useState('')
  const [visibility, setVisibility] = useState<'INTERNAL' | 'SHARED'>('SHARED')
  const [submitError, setSubmitError] = useState('')
  async function send(e: FormEvent) {
    e.preventDefault()
    try { await workRequest(`/dossiers/${id}/commentaires`, 'POST', { body, visibility }); setBody(''); await reload() }
    catch (e) { setSubmitError(String(e)) }
  }
  return <Page title="Commentaires"><Message error={error || submitError} />{loading && <p>Chargement…</p>}
    {!loading && data?.length === 0 && <p>Aucun commentaire.</p>}
    <ul>{data?.map(c => <li key={c.id}>{c.body} · {c.authorName} · <DateText value={c.createdAt} /> · <span className="work-badge">{c.visibility === 'INTERNAL' ? 'Interne' : 'Partagé'}</span></li>)}</ul>
    <form onSubmit={send} className="work-form"><label>Commentaire<textarea required value={body} onChange={e => setBody(e.target.value)} /></label>
      {!portal && <label>Visibilité<select value={visibility} onChange={e => setVisibility(e.target.value as 'INTERNAL' | 'SHARED')}>
        <option value="SHARED">Partagé avec le client</option><option value="INTERNAL">Interne</option></select></label>}
      <button>Envoyer</button></form></Page>
}

export function TasksPage() {
  const { data, error, loading, reload } = useLoad<Task[]>('/taches')
  const [submitError, setSubmitError] = useState('')
  async function complete(id: string) {
    try { await workRequest(`/taches/${id}/terminer`, 'POST'); await reload() } catch (e) { setSubmitError(String(e)) }
  }
  async function remove(id: string) {
    try { await workRequest(`/taches/${id}`, 'DELETE'); await reload() } catch (e) { setSubmitError(String(e)) }
  }
  return <Page title="Tâches"><Link to="/taches/nouvelle">Créer une tâche</Link><Message error={error || submitError} />
    {loading && <p>Chargement…</p>}{!loading && data?.length === 0 && <p>Aucune tâche.</p>}
    <ul>{data?.map(t => <li key={t.id}>{t.title} · <Link to={`/dossiers/${t.caseId}`}>Dossier</Link> · {t.assigneeName} · {t.priority} · <DateText value={t.dueAt} /> · <span className="work-badge">{t.completedAt ? 'Terminée' : t.overdue ? 'En retard' : 'À faire'}</span>{' '}
      {!t.completedAt && <button onClick={() => void complete(t.id)}>Terminer</button>}{' '}
      <Link to={`/taches/${t.id}`}>Modifier</Link>{' '}<button onClick={() => void remove(t.id)}>Supprimer</button></li>)}</ul></Page>
}

export function NewTaskPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { data: cases } = useLoad<Case[]>('/dossiers')
  const { data: tasks } = useLoad<Task[]>(id ? '/taches' : null)
  const [caseId, setCaseId] = useState('')
  const { data: candidates } = useLoad<{ userId: string; displayName: string; role: string }[]>(
    caseId ? `/dossiers/${caseId}/candidats` : null)
  const [title, setTitle] = useState('')
  const [dueAt, setDueAt] = useState('')
  const [assigneeId, setAssigneeId] = useState('')
  const [priority, setPriority] = useState('NORMAL')
  const [error, setError] = useState('')
  useEffect(() => {
    const task = tasks?.find(t => t.id === id)
    if (task) {
      setCaseId(task.caseId); setTitle(task.title); setAssigneeId(task.assigneeId); setPriority(task.priority)
      setDueAt(task.dueAt ? task.dueAt.slice(0, 16) : '')
    }
  }, [tasks, id])
  async function save(e: FormEvent) {
    e.preventDefault()
    try { await workRequest(id ? `/taches/${id}` : '/taches', id ? 'PUT' : 'POST',
      { caseId, title, assigneeId, priority, dueAt: dueAt ? new Date(dueAt).toISOString() : null }); navigate('/taches') }
    catch (e) { setError(String(e)) }
  }
  return <Page title={id ? 'Modifier la tâche' : 'Nouvelle tâche'}><Message error={error} /><form onSubmit={save} className="work-form">
    <label>Dossier<select required disabled={!!id} value={caseId} onChange={e => setCaseId(e.target.value)}><option value="">Choisir</option>
      {cases?.map(c => <option value={c.id} key={c.id}>{c.title}</option>)}</select></label>
    <Field label="Titre" value={title} onChange={setTitle} required />
    <label>Responsable<select required value={assigneeId} onChange={e => setAssigneeId(e.target.value)}>
      <option value="">Choisir</option>{candidates?.filter(c => c.role === 'lawyer').map(c =>
        <option key={c.userId} value={c.userId}>{c.displayName}</option>)}</select></label>
    <label>Priorité<select value={priority} onChange={e => setPriority(e.target.value)}><option value="LOW">Basse</option><option value="NORMAL">Normale</option><option value="HIGH">Haute</option></select></label>
    <label>Échéance<input type="datetime-local" value={dueAt} onChange={e => setDueAt(e.target.value)} /></label>
    <button>Enregistrer</button></form></Page>
}

export function DashboardPage() {
  const { data, error } = useLoad<{ casesByStatus: { status: string; total: number }[]; overdueTasks: number }>('/tableau-de-bord')
  // Chef de projet (US-28) : raccorder ici les indicateurs heures et impayés du BFF
  // lorsque les API de temps et factures d'Oumaima seront livrées. Le backend métier
  // renvoie déjà les dossiers par statut et les tâches en retard dans le périmètre autorisé.
  return <Page title="Tableau de bord"><Message error={error} /><div className="dashboard-cards">
    <Link to="/dossiers">Dossiers · {data?.casesByStatus.map(s => `${s.status} ${s.total}`).join(' · ') ?? '…'}</Link>
    <Link to="/taches">Tâches en retard · {data?.overdueTasks ?? '…'}</Link>
    <div>Heures · Indisponible<br /><Link to="/temps">Voir les temps</Link></div>
    <div>Impayés · Indisponible<br /><Link to="/factures">Voir les factures</Link></div></div></Page>
}
