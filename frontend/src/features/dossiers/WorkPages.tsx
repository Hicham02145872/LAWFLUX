import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { Page } from '../../shared/Page'
import type { DocumentItem } from '../documents-facturation/documents/types'
import { DocumentItemsList } from '../documents-facturation/documents/DocumentItemsList'
import { authorizedFetch, getProfile } from '../system/auth'
import { workRequest, type Case, type Client, type Comment, type History, type PageSlice, type PortalSummary, type Task } from './workApi'
import './fatima.css'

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
  return ({ CREATED: 'Dossier créé', UPDATED: 'Dossier modifié', ARCHIVED: 'Dossier archivé',
    STAFF_ASSIGNED: 'Membre affecté', STAFF_REMOVED: 'Membre retiré',
    CLIENT_ACCESS_GRANTED: 'Accès client autorisé', CLIENT_ACCESS_REVOKED: 'Accès client retiré',
    TASK_CREATED: 'Tâche créée', TASK_UPDATED: 'Tâche modifiée', TASK_COMPLETED: 'Tâche terminée',
    TASK_REOPENED: 'Tâche rouverte', TASK_DELETED: 'Tâche supprimée',
    INTERNAL_COMMENT_ADDED: 'Note interne ajoutée', SHARED_COMMENT_ADDED: 'Commentaire partagé ajouté',
  } as Record<string, string>)[event] ?? event
}
function priorityLabel(priority: string) {
  return ({ LOW: 'Basse', NORMAL: 'Normale', HIGH: 'Haute' } as Record<string, string>)[priority] ?? priority
}
function statusLabel(status: string) {
  return ({ OPEN: 'Ouvert', IN_PROGRESS: 'En cours', CLOSED: 'Clos', ARCHIVED: 'Archivé' } as Record<string, string>)[status] ?? status
}
function StatusBadge({ status }: { status: string }) {
  return <span className={`work-badge work-badge--${status.toLowerCase()}`}>{statusLabel(status)}</span>
}
function SectionHeading({ title, action }: { title: string; action?: ReactNode }) {
  return <div className="fatima-section-heading"><h2>{title}</h2>{action}</div>
}
function Field({ label, value, onChange, required = false, disabled = false, type = 'text', maxLength }: {
  label: string; value: string; onChange: (v: string) => void; required?: boolean; disabled?: boolean; type?: string; maxLength?: number
}) {
  return <label>{label}<input type={type} value={value} required={required} disabled={disabled} maxLength={maxLength} onChange={e => onChange(e.target.value)} /></label>
}
function Actions({ children }: { children: ReactNode }) { return <div className="work-actions">{children}</div> }

function CaseTasksSection({ caseId, archived }: { caseId: string; archived: boolean }) {
  const [page, setPage] = useState(0)
  const { data, error, loading } = useLoad<Task[]>(`/taches?caseId=${encodeURIComponent(caseId)}&page=${page}`)
  return <section className="fatima-info-panel"><SectionHeading title="Tâches prioritaires du dossier" action={!archived && <Link to={`/taches/nouvelle?caseId=${caseId}`}>+ Ajouter une tâche</Link>} />
    <Message error={error} />{loading && <p>Chargement…</p>}
    {!loading && data?.length === 0 && <p>Aucune tâche pour ce dossier.</p>}
    <ul className="fatima-task-list">{data?.map(task => <li key={task.id}><span className="fatima-task-dot" /><div><strong><Link to={`/taches/${task.id}`}>{task.title}</Link></strong>
      <small>{task.assigneeName} · {priorityLabel(task.priority)} · <DateText value={task.dueAt} /></small></div><span className={`work-badge ${task.overdue ? 'work-badge--urgent' : ''}`}>
        {task.completedAt ? 'Terminée' : task.overdue ? 'En retard' : 'À faire'}</span></li>)}</ul>
    <Actions><button disabled={page === 0} onClick={() => setPage(page - 1)}>Précédent</button><span>Page {page + 1}</span>
      <button disabled={!data || data.length < 50} onClick={() => setPage(page + 1)}>Suivant</button></Actions>
  </section>
}

function SharedDocuments({ documents, available }: { documents: DocumentItem[]; available: boolean }) {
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
  return <section className="fatima-info-panel"><SectionHeading title="Documents partagés avec vous" />
    <Message error={downloadError} />
    {!available ? <p>Les pièces sont momentanément indisponibles.</p> : documents.length === 0 ? <p>Aucune pièce partagée.</p>
      : <DocumentItemsList documents={documents} portal onDownload={(id, name) => void download(id, name)} />}</section>
}

export function ClientsPage() {
  const [params, setParams] = useSearchParams()
  const search = params.get('search') ?? ''
  const status = params.get('status') ?? ''
  const page = Math.max(0, Number(params.get('page') || 0) || 0)
  const { data, error, loading, reload } = useLoad<Client[]>(`/clients?${new URLSearchParams({ search, status, page: String(page) })}`)
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const selected = data?.find(c => c.id === selectedId) ?? data?.[0]
  async function archive(id: string) {
    setBusy(true)
    setActionError('')
    try { await workRequest(`/clients/${id}/archiver`, 'POST'); await reload() }
    catch (e) { setActionError(String(e)) }
    finally { setBusy(false) }
  }
  return <Page title="Répertoire & portefeuille des clients">
    <div className="fatima-page-intro"><p>Retrouvez les clients du cabinet et ouvrez leur fiche pour consulter leurs coordonnées.</p><Link className="fatima-primary-link" to="/clients/nouveau">+ Nouveau client</Link></div>
    <div className="fatima-metrics fatima-metrics--three">
      <div><span>Clients sur cette page</span><strong>{loading ? '…' : data?.length ?? '—'}</strong></div>
      <div><span>Clients actifs sur cette page</span><strong>{loading ? '…' : data?.filter(c => !c.archivedAt).length ?? '—'}</strong></div>
      <div><span>Clients archivés sur cette page</span><strong>{loading ? '…' : data?.filter(c => c.archivedAt).length ?? '—'}</strong></div>
    </div>
    <div className="fatima-filterbar"><label className="sr-only" htmlFor="client-search">Rechercher un client</label>
      <input id="client-search" type="search" placeholder="Nom, courriel, ICE, RC ou identifiant fiscal…" value={search} onChange={e => setParams({ search: e.target.value, status, page: '0' })} />
      <label className="sr-only" htmlFor="client-status">Statut du client</label><select id="client-status" value={status} onChange={e => setParams({ search, status: e.target.value, page: '0' })}>
        <option value="">Tous les clients</option><option value="ACTIVE">Actifs</option><option value="ARCHIVED">Archivés</option></select>
      <button type="button" className="fatima-quiet-button" onClick={() => setParams({})} disabled={!search && !status && page === 0}>Effacer</button></div>
    <Message error={error || actionError} />
    {loading ? <p>Chargement…</p> : data === null ? null : data.length === 0 ? <p>Aucun client pour ces critères.</p> : <div className="work-detail-layout fatima-list-layout"><div className="fatima-list-panel"><table className="work-table"><thead>
      <tr><th>Client / Mandant</th><th>Coordonnées</th><th>État</th><th>Action</th></tr></thead>
      <tbody>{data.map(c => <tr key={c.id} className={selected?.id === c.id ? 'is-selected' : ''}><td><span className="fatima-initials">{c.name.slice(0, 2).toUpperCase()}</span><Link to={`/clients/${c.id}`}>{c.name}</Link></td>
        <td>{c.email || '—'}<br /><small>{c.phone || '—'}</small></td><td><span className={`work-badge ${c.archivedAt ? 'work-badge--archived' : 'work-badge--open'}`}>{c.archivedAt ? 'Archivé' : 'Actif'}</span></td>
        <td><button type="button" className="fatima-quiet-button" onClick={() => setSelectedId(c.id)}>Aperçu</button></td></tr>)}</tbody></table></div>
      {selected && <aside className="work-aside fatima-preview" aria-label="Aperçu du client"><span className="fatima-eyebrow">Votre client</span><div className="fatima-preview-identity"><span className="fatima-initials">{selected.name.slice(0, 2).toUpperCase()}</span><h2>{selected.name}</h2></div>
        <p><span className={`work-badge ${selected.archivedAt ? 'work-badge--archived' : 'work-badge--open'}`}>{selected.archivedAt ? 'Archivé' : 'Actif'}</span></p>
        <dl><dt>Courriel</dt><dd>{selected.email || '—'}</dd><dt>Téléphone</dt><dd>{selected.phone || '—'}</dd></dl>
        <Actions><Link to={`/clients/${selected.id}`}>Consulter la fiche client</Link>
          {!selected.archivedAt && <button disabled={busy} onClick={() => void archive(selected.id)}>Archiver</button>}</Actions>
      </aside>}</div>}
    <Actions><button disabled={page === 0} onClick={() => setParams({ search, status, page: String(page - 1) })}>Précédent</button><span>Page {page + 1}</span>
      <button disabled={!data || data.length < 50} onClick={() => setParams({ search, status, page: String(page + 1) })}>Suivant</button></Actions></Page>
}

export function ClientFormPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { data, error, loading } = useLoad<Client>(id ? `/clients/${id}` : null)
  const { data: clientCases, error: casesError } = useLoad<Case[]>(id ? `/dossiers?clientId=${encodeURIComponent(id)}` : null)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [clientType, setClientType] = useState<Client['clientType']>('COMPANY')
  const [ice, setIce] = useState('')
  const [registrationNumber, setRegistrationNumber] = useState('')
  const [taxNumber, setTaxNumber] = useState('')
  const [address, setAddress] = useState('')
  const [city, setCity] = useState('')
  const [representativeName, setRepresentativeName] = useState('')
  const [submitError, setSubmitError] = useState('')
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  useEffect(() => { if (id && data) {
    setName(data.name); setEmail(data.email ?? ''); setPhone(data.phone ?? ''); setClientType(data.clientType)
    setIce(data.ice ?? ''); setRegistrationNumber(data.registrationNumber ?? ''); setTaxNumber(data.taxNumber ?? '')
    setAddress(data.address ?? ''); setCity(data.city ?? ''); setRepresentativeName(data.representativeName ?? '')
  } }, [id, data])
  async function save(e: FormEvent) {
    e.preventDefault()
    setSaving(true)
    setSaved(false)
    setSubmitError('')
    try {
      const result = await workRequest<{ id: string } | void>(id ? `/clients/${id}` : '/clients', id ? 'PUT' : 'POST',
        { name, email, phone, clientType, ice, registrationNumber, taxNumber, address, city, representativeName })
      if (id) setSaved(true)
      else navigate(`/clients/${result?.id}`)
    } catch (e) { setSubmitError(String(e)) }
    finally { setSaving(false) }
  }
  return <Page title={id ? data?.name || 'Fiche client' : 'Enrôlement d’un nouveau client / Fiche KYC'}>
    <div className="fatima-page-intro"><p>{id ? 'Identité, coordonnées et dossiers associés à ce client.' : 'Renseignez les informations du client pour créer sa fiche au cabinet.'}</p><Link to="/clients">Retour aux clients</Link></div>
    <Message error={id ? error : ''} /><Message error={submitError} />{saved && <p role="status">Client enregistré.</p>}
    {id && loading ? <p>Chargement…</p> : id && !data ? null : <div className="work-detail-layout"><form onSubmit={save} className="work-form work-panel">
      <section className="work-form-section"><h2>01 · Nature du client & identification légale</h2>
        <label>Nature du client<select value={clientType} disabled={!!data?.archivedAt} onChange={e => setClientType(e.target.value as Client['clientType'])}>
          <option value="COMPANY">Personne morale</option><option value="PERSON">Personne physique</option><option value="UNSPECIFIED">Non précisée</option></select></label>
        <Field label={clientType === 'PERSON' ? 'Nom complet' : 'Raison sociale / Dénomination'} value={name} onChange={setName} required maxLength={255} disabled={!!data?.archivedAt} />
        <div className="fatima-field-grid"><Field label="ICE" value={ice} onChange={setIce} maxLength={32} disabled={!!data?.archivedAt} />
          <Field label="Registre de commerce" value={registrationNumber} onChange={setRegistrationNumber} maxLength={80} disabled={!!data?.archivedAt} />
          <Field label="Identifiant fiscal" value={taxNumber} onChange={setTaxNumber} maxLength={80} disabled={!!data?.archivedAt} /></div></section>
      <section className="work-form-section"><h2>02 · Coordonnées & représentation</h2>
        <Field label="Courriel" value={email} onChange={setEmail} type="email" maxLength={255} disabled={!!data?.archivedAt} />
        <div className="fatima-field-grid"><Field label="Téléphone" value={phone} onChange={setPhone} type="tel" maxLength={80} disabled={!!data?.archivedAt} />
          <Field label="Ville" value={city} onChange={setCity} maxLength={120} disabled={!!data?.archivedAt} />
          <Field label="Représentant / interlocuteur" value={representativeName} onChange={setRepresentativeName} maxLength={255} disabled={!!data?.archivedAt} /></div>
        <Field label="Adresse" value={address} onChange={setAddress} maxLength={500} disabled={!!data?.archivedAt} /></section>
      {!data?.archivedAt && <div className="fatima-form-actions"><Link to="/clients">Annuler</Link><button disabled={saving}>{saving ? 'Enregistrement…' : id ? 'Enregistrer les modifications' : 'Valider et créer le client'}</button></div>}
    </form><aside className="work-aside fatima-preview" aria-label="Résumé du client">
      <span className="fatima-eyebrow">Fiche client</span><h2>{name || 'Nouveau client'}</h2>
      <p><span className={`work-badge ${data?.archivedAt ? 'work-badge--archived' : 'work-badge--open'}`}>{data?.archivedAt ? 'Archivé' : id ? 'Actif' : 'En création'}</span></p>
      <dl><dt>Nature</dt><dd>{clientType === 'COMPANY' ? 'Personne morale' : clientType === 'PERSON' ? 'Personne physique' : 'Non précisée'}</dd>
        <dt>ICE</dt><dd>{ice || 'Non renseigné'}</dd><dt>Ville</dt><dd>{city || '—'}</dd>
        <dt>Courriel</dt><dd>{email || '—'}</dd><dt>Téléphone</dt><dd>{phone || '—'}</dd></dl>
      {id && !data?.archivedAt && <Actions><Link to={`/dossiers/nouveau?clientId=${id}`}>Ouvrir un dossier</Link></Actions>}
    </aside></div>}
    {id && <section className="fatima-info-panel fatima-client-cases"><SectionHeading title="Dossiers du client" action={!data?.archivedAt && <Link to={`/dossiers/nouveau?clientId=${id}`}>+ Nouveau dossier</Link>} />
      <Message error={casesError} />{clientCases === null && !casesError ? <p>Chargement…</p> : clientCases?.length === 0 ? <p>Aucun dossier associé.</p> :
        <ul className="fatima-recent-list">{clientCases?.map(c => <li key={c.id}><Link to={`/dossiers/${c.id}`}>{c.title}</Link><StatusBadge status={c.status} /></li>)}</ul>}</section>}</Page>
}

export function CasesPage({ portal = false }: { portal?: boolean }) {
  const manager = getProfile()?.roles.includes('cabinet_manager') ?? false
  const [params, setParams] = useSearchParams()
  const search = params.get('search') ?? ''
  const status = params.get('status') ?? ''
  const page = Math.max(0, Number(params.get('page') || 0) || 0)
  const path = `${portal ? '/portail/dossiers/page' : '/dossiers/page'}?${new URLSearchParams({ search, status, page: String(page) })}`
  const { data, error, loading } = useLoad<PageSlice<Case>>(path)
  const items = data?.items
  return <Page title={portal ? 'Mes dossiers' : 'Dossiers du cabinet'}>
    {portal ? <div className="fatima-portal-hero"><span className="fatima-eyebrow">Votre espace sécurisé</span><h2>Bienvenue sur votre portail client</h2>
      <p>Consultez les dossiers auxquels votre cabinet vous a donné accès, ainsi que les pièces partagées.</p>
      <div className="fatima-portal-stats"><span><strong>{loading ? '…' : items?.length ?? '—'}</strong> dossiers sur cette page</span><span><strong>{loading ? '…' : items?.filter(c => c.status === 'IN_PROGRESS').length ?? '—'}</strong> en cours</span></div></div>
      : <><div className="fatima-page-intro"><p>Retrouvez les dossiers autorisés et suivez leur avancement.</p>{manager && <Link className="fatima-primary-link" to="/dossiers/nouveau">+ Nouveau dossier</Link>}</div>
        <div className="fatima-metrics fatima-metrics--four"><div><span>Dossiers sur cette page</span><strong>{loading ? '…' : items?.length ?? '—'}</strong></div>
          <div><span>Ouverts</span><strong>{loading ? '…' : items?.filter(c => c.status === 'OPEN').length ?? '—'}</strong></div>
          <div><span>En cours</span><strong>{loading ? '…' : items?.filter(c => c.status === 'IN_PROGRESS').length ?? '—'}</strong></div>
          <div><span>Clos / archivés</span><strong>{loading ? '…' : items?.filter(c => c.status === 'CLOSED' || c.status === 'ARCHIVED').length ?? '—'}</strong></div></div></>}
    <div className="fatima-filterbar"><input aria-label="Rechercher un dossier" type="search" placeholder={portal ? 'Rechercher un dossier…' : 'Rechercher par titre, client ou référence…'} value={search} onChange={e => setParams({ search: e.target.value, status, page: '0' })} />
      <select aria-label="Statut" value={status} onChange={e => setParams({ search, status: e.target.value, page: '0' })}>
        <option value="">Tous les statuts</option><option value="OPEN">Ouvert</option><option value="IN_PROGRESS">En cours</option><option value="CLOSED">Clos</option><option value="ARCHIVED">Archivé</option></select>
      <button type="button" className="fatima-quiet-button" onClick={() => setParams({})} disabled={!search && !status && page === 0}>Effacer</button></div>
    <Message error={error} />{loading ? <p>Chargement…</p> : data === null ? null : items?.length === 0 ? <p>Aucun dossier pour ces critères.</p> : portal ?
      <div className="fatima-case-cards">{items?.map(c => <article className="fatima-case-card" key={c.id}>
        <div className="fatima-case-card-top"><span className="fatima-eyebrow">Dossier · {c.id.slice(0, 8).toUpperCase()}</span><StatusBadge status={c.status} /></div>
        <h2><Link to={`/portail/dossiers/${c.id}`}>{c.title}</Link></h2><p>{c.description || 'Aucune description renseignée.'}</p>
        <div className="fatima-case-card-footer"><span>Ouvert le <DateText value={c.createdAt} /></span><Link to={`/portail/dossiers/${c.id}`}>Ouvrir le dossier →</Link></div>
      </article>)}</div> : <div className="fatima-list-panel"><SectionHeading title="Dossiers accessibles" /><table className="work-table"><thead><tr><th>Dossier</th><th>Client</th><th>Statut</th><th>Ouverture</th></tr></thead>
        <tbody>{items?.map(c => <tr key={c.id}><td><span className="fatima-case-ref">{c.id.slice(0, 8).toUpperCase()}</span><br /><Link to={`/dossiers/${c.id}`}>{c.title}</Link></td>
          <td>{c.clientName || '—'}</td><td><StatusBadge status={c.status} /></td><td><DateText value={c.createdAt} /></td></tr>)}</tbody></table></div>}
    <Actions><button disabled={page === 0} onClick={() => setParams({ search, status, page: String(page - 1) })}>Précédent</button>
      <span>Page {(data?.page ?? page) + 1}</span><button disabled={loading || !data?.hasNext} onClick={() => setParams({ search, status, page: String(page + 1) })}>Suivant</button></Actions>
  </Page>
}

export function CasePage({ portal = false, create = false }: { portal?: boolean; create?: boolean }) {
  const manager = getProfile()?.roles.includes('cabinet_manager') ?? false
  const { id } = useParams()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const { data: regularCase, error: regularError, loading: regularLoading, reload } = useLoad<Case>(id && !portal ? `/dossiers/${id}` : null)
  const { data: portalSummary, error: portalError, loading: portalLoading } = useLoad<PortalSummary>(id && portal ? `/portail/dossiers/${id}/synthese` : null)
  const data = portal ? portalSummary?.dossier ?? null : regularCase
  const error = portal ? portalError : regularError
  const loading = portal ? portalLoading : regularLoading
  const { data: clients } = useLoad<Client[]>(!portal && manager ? '/clients' : null)
  const initialClientId = create ? searchParams.get('clientId') ?? '' : ''
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [clientId, setClientId] = useState(initialClientId)
  const { data: selectedClient } = useLoad<Client>(!portal && manager && clientId && clients && !clients.some(c => c.id === clientId)
    ? `/clients/${clientId}` : null)
  const [status, setStatus] = useState('OPEN')
  const [submitError, setSubmitError] = useState('')
  const [working, setWorking] = useState(false)
  const [feedback, setFeedback] = useState('')
  useEffect(() => { if (data && id) { setTitle(data.title); setDescription(data.description); setClientId(data.clientId); setStatus(data.status) } }, [data, id])
  async function save(e: FormEvent) {
    e.preventDefault()
    setWorking(true)
    setSubmitError('')
    setFeedback('')
    try {
      const result = await workRequest<{ id: string } | void>(id ? `/dossiers/${id}` : '/dossiers', id ? 'PUT' : 'POST', { title, description, clientId, status })
      if (id) { await reload(); setFeedback('Dossier enregistré.') } else navigate(`/dossiers/${result?.id}`)
    } catch (e) { setSubmitError(String(e)) }
    finally { setWorking(false) }
  }
  async function archive() {
    setWorking(true)
    setSubmitError('')
    setFeedback('')
    try { await workRequest(`/dossiers/${id}/archiver`, 'POST'); await reload(); setFeedback('Dossier archivé.') }
    catch (e) { setSubmitError(String(e)) }
    finally { setWorking(false) }
  }
  return <Page title={create ? 'Ouverture d’un dossier' : data?.title || (portal ? 'Détail du dossier' : 'Fiche dossier')}>
    {create && <div className="fatima-page-intro"><p>Renseignez le mandat, l’objet du litige et les informations utiles à l’ouverture du dossier.</p>
      <Link to="/dossiers">Retour aux dossiers</Link></div>}
    <Message error={id ? error : ''} /><Message error={submitError} />{feedback && <p role="status">{feedback}</p>}
    {id && data && <div className="fatima-case-hero"><div><span className="fatima-eyebrow">Dossier · {id.slice(0, 8).toUpperCase()}</span><h2>{data.title}</h2>
      <p>{data.description || 'Aucune description renseignée.'}</p><div className="fatima-hero-meta"><StatusBadge status={data.status} /><span>Ouvert le <DateText value={data.createdAt} /></span>{!portal && <span>Client : {data.clientName || '—'}</span>}</div></div></div>}
    {portal ? loading ? <p>Chargement…</p> : data ? <div className="fatima-portal-detail"><div className="fatima-main-column"><SectionHeading title="Synthèse du dossier" />
      <div className="fatima-info-panel"><p>{data.description || 'Aucune description renseignée.'}</p></div><SharedDocuments documents={portalSummary?.documents ?? []} available={portalSummary?.documentsAvailable ?? false} />
      <div className="fatima-info-panel"><SectionHeading title="Échanges & messages" action={<Link to={`/portail/dossiers/${id}/commentaires`}>Ouvrir les commentaires →</Link>} />
        <p>Échangez avec l’équipe du cabinet au sujet de ce dossier.</p></div></div>
      <aside className="fatima-side-column"><div className="fatima-info-panel"><h2>Votre dossier</h2><dl><dt>Référence</dt><dd>{id?.slice(0, 8).toUpperCase()}</dd>
        <dt>Statut</dt><dd>{statusLabel(data.status)}</dd><dt>Ouverture</dt><dd><DateText value={data.createdAt} /></dd></dl></div></aside></div> : null : id && loading ? <p>Chargement…</p> : id && !data ? null :
      <>{id && data && <div className="fatima-info-panel"><SectionHeading title="Synthèse du dossier" /><p>{data.description || 'Aucune description renseignée.'}</p></div>}
      {manager ? <div className="work-detail-layout"><form onSubmit={save} className="work-form work-panel">
        <section className="work-form-section"><h2>01 · Informations générales & mandat</h2>
          <Field label="Titre du dossier" value={title} onChange={setTitle} required maxLength={255} disabled={data?.status === 'ARCHIVED'} />
          <label>Client<select required disabled={data?.status === 'ARCHIVED'} value={clientId} onChange={e => setClientId(e.target.value)}><option value="">Choisir</option>
            {clients?.filter(c => !c.archivedAt || c.id === clientId).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            {selectedClient && !clients?.some(c => c.id === selectedClient.id) && <option value={selectedClient.id}>{selectedClient.name}</option>}</select></label></section>
        <section className="work-form-section"><h2>02 · Objet & suivi du dossier</h2>
          <label>Description<textarea maxLength={5000} disabled={data?.status === 'ARCHIVED'} value={description} onChange={e => setDescription(e.target.value)} /></label>
          {id && <label>Statut<select disabled={data?.status === 'ARCHIVED'} value={status} onChange={e => setStatus(e.target.value)}><option value="OPEN">Ouvert</option><option value="IN_PROGRESS">En cours</option><option value="CLOSED">Clos</option>{status === 'ARCHIVED' && <option value="ARCHIVED">Archivé</option>}</select></label>}</section>
        {data?.status !== 'ARCHIVED' && <button disabled={working}>{working ? 'Enregistrement…' : 'Enregistrer'}</button>}</form><aside className="work-aside" aria-label="Résumé du dossier">
          <h2>Résumé du dossier</h2><strong>{title || 'Nouveau dossier'}</strong>
          <dl><dt>Client</dt><dd>{clients?.find(c => c.id === clientId)?.name ?? selectedClient?.name ?? data?.clientName ?? 'À choisir'}</dd>
            <dt>Statut</dt><dd>{status}</dd>{id && <><dt>Référence</dt><dd>{id.slice(0, 8).toUpperCase()}</dd></>}</dl>
        </aside></div> : <><p>{data?.description}</p><p>Statut · {data?.status}</p></>}
        {id && <><div className="fatima-tabs"><Link to={`/dossiers/${id}`}>Vue d’ensemble</Link>{manager && <Link to={`/dossiers/${id}/acces`}>Accès</Link>}<Link to={`/dossiers/${id}/historique`}>Historique</Link>
          <Link to={`/dossiers/${id}/commentaires`}>Commentaires</Link><Link to={`/dossiers/${id}/documents`}>Documents</Link></div>
          {manager && data?.status !== 'ARCHIVED' && <Actions><button disabled={working} onClick={() => void archive()}>Archiver le dossier</button></Actions>}
          <CaseTasksSection caseId={id} archived={data?.status === 'ARCHIVED'} /></>}</>}
  </Page>
}

export function HistoryPage() {
  const { id } = useParams()
  const [page, setPage] = useState(0)
  const { data, error, loading } = useLoad<History[]>(`/dossiers/${id}/historique?page=${page}`)
  return <Page title="Historique & audit du dossier"><div className="fatima-page-intro"><p>Chronologie des événements enregistrés sur ce dossier.</p><Link to={`/dossiers/${id}`}>Retour au dossier</Link></div>
    <Message error={error} />{loading && <p>Chargement…</p>}
    {!loading && data?.length === 0 && <p>Aucun événement.</p>}<div className="fatima-audit-layout"><ol className="fatima-timeline">{data?.map((item, i) => <li key={`${item.createdAt}-${i}`}>
      <span className="fatima-timeline-dot" /><article><div className="fatima-task-card-head"><strong>{historyLabel(item.eventType)}</strong><span className="fatima-eyebrow"><DateText value={item.createdAt} /></span></div>
      <p>Par {item.actorName}</p>{item.details && <p>{item.details}</p>}</article></li>)}</ol><aside className="fatima-info-panel"><h2>Traçabilité du dossier</h2><p>Les événements sont conservés dans l’ordre chronologique. Seuls les membres du cabinet autorisés peuvent consulter cet historique.</p></aside></div>
    <Actions><button disabled={page === 0} onClick={() => setPage(page - 1)}>Précédent</button><span>Page {page + 1}</span>
      <button disabled={!data || data.length < 50} onClick={() => setPage(page + 1)}>Suivant</button></Actions></Page>
}

export function CommentsPage({ portal = false }: { portal?: boolean }) {
  const { id } = useParams()
  const { data: caseDetails } = useLoad<Case>(id ? `${portal ? '/portail' : ''}/dossiers/${id}` : null)
  const { data, error, loading, reload } = useLoad<Comment[]>(`/dossiers/${id}/commentaires`)
  const [body, setBody] = useState('')
  const [visibility, setVisibility] = useState<'INTERNAL' | 'SHARED'>('SHARED')
  const [submitError, setSubmitError] = useState('')
  async function send(e: FormEvent) {
    e.preventDefault()
    try { await workRequest(`/dossiers/${id}/commentaires`, 'POST', { body, visibility }); setBody(''); await reload() }
    catch (e) { setSubmitError(String(e)) }
  }
  return <Page title={portal ? 'Échanges avec le cabinet' : 'Commentaires du dossier'}><div className="fatima-page-intro"><p>{portal ? 'Échangez avec l’équipe en charge de votre dossier.' : 'Distinguez les notes internes des messages partagés avec le client.'}</p>
      <Link to={`${portal ? '/portail' : ''}/dossiers/${id}`}>Retour au dossier</Link></div><Message error={error || submitError} />{loading && <p>Chargement…</p>}
    <div className="fatima-comments-layout"><div className="fatima-main-column"><section className="fatima-info-panel"><SectionHeading title={portal ? 'Fil des échanges' : 'Échanges & observations'} />
      {!loading && data?.length === 0 && <p>Aucun commentaire.</p>}
      <ul className="fatima-comment-list">{data?.map(c => <li key={c.id} className={c.visibility === 'INTERNAL' ? 'is-internal' : ''}>
        <div className="fatima-comment-meta"><span className="fatima-initials">{c.authorName.slice(0, 2).toUpperCase()}</span><strong>{c.authorName}</strong>
          <small><DateText value={c.createdAt} /></small><span className="work-badge">{c.visibility === 'INTERNAL' ? 'Interne' : 'Partagé'}</span></div><p>{c.body}</p></li>)}</ul></section>
      {caseDetails?.status === 'ARCHIVED' ? <p>Ce dossier est archivé. Les échanges restent consultables en lecture seule.</p> : <form onSubmit={send} className="work-form work-panel fatima-comment-form"><h2>Rédiger un message</h2>
        {!portal && <label>Visibilité<select value={visibility} onChange={e => setVisibility(e.target.value as 'INTERNAL' | 'SHARED')}>
          <option value="SHARED">Partagé avec le client</option><option value="INTERNAL">Interne au cabinet</option></select></label>}
        <label>Commentaire<textarea required maxLength={5000} value={body} onChange={e => setBody(e.target.value)} placeholder="Saisissez votre message…" /></label>
        <button>{portal ? 'Envoyer au cabinet' : 'Publier le commentaire'}</button></form>}</div>
      <aside className="fatima-side-column"><div className="fatima-info-panel"><h2>Visibilité des messages</h2>
        <p>{portal ? 'Seuls les commentaires partagés avec vous sont affichés ici.' : 'Les notes internes restent réservées au cabinet. Les messages partagés sont visibles par les clients autorisés.'}</p></div></aside></div></Page>
}

export function TasksPage() {
  const [page, setPage] = useState(0)
  const [status, setStatus] = useState('')
  const [priority, setPriority] = useState('')
  const [search, setSearch] = useState('')
  const { data, error, loading, reload } = useLoad<Task[]>(`/taches?${new URLSearchParams({ status, priority, search, page: String(page) })}`)
  const [submitError, setSubmitError] = useState('')
  async function complete(id: string) {
    try { await workRequest(`/taches/${id}/terminer`, 'POST'); await reload() } catch (e) { setSubmitError(String(e)) }
  }
  async function reopen(id: string) {
    try { await workRequest(`/taches/${id}/rouvrir`, 'POST'); await reload() } catch (e) { setSubmitError(String(e)) }
  }
  async function remove(id: string) {
    try { await workRequest(`/taches/${id}`, 'DELETE'); await reload() } catch (e) { setSubmitError(String(e)) }
  }
  return <Page title="Tâches & diligences du cabinet"><div className="fatima-page-intro"><p>Suivez les diligences attribuées aux membres du cabinet.</p>
      <Link className="fatima-primary-link" to="/taches/nouvelle">+ Nouvelle tâche</Link></div>
    <div className="fatima-metrics fatima-metrics--four"><div><span>Tâches sur cette page</span><strong>{loading ? '…' : data?.length ?? '—'}</strong></div>
      <div><span>À faire</span><strong>{loading ? '…' : data?.filter(t => !t.completedAt).length ?? '—'}</strong></div>
      <div><span>En retard</span><strong>{loading ? '…' : data?.filter(t => t.overdue && !t.completedAt).length ?? '—'}</strong></div>
      <div><span>Terminées</span><strong>{loading ? '…' : data?.filter(t => t.completedAt).length ?? '—'}</strong></div></div>
    <div className="fatima-filterbar"><input aria-label="Rechercher une tâche" type="search" placeholder="Rechercher une tâche…" value={search} onChange={event => { setSearch(event.target.value); setPage(0) }} />
      <select aria-label="État" value={status} onChange={event => { setStatus(event.target.value); setPage(0) }}>
        <option value="">Tous les états</option><option value="OPEN">À faire</option><option value="DONE">Terminées</option></select>
      <select aria-label="Priorité" value={priority} onChange={event => { setPriority(event.target.value); setPage(0) }}>
        <option value="">Toutes les priorités</option><option value="LOW">Basse</option><option value="NORMAL">Normale</option><option value="HIGH">Haute</option></select></div>
    <Message error={error || submitError} />{loading && <p>Chargement…</p>}{!loading && data?.length === 0 && <p>Aucune tâche pour ces critères.</p>}
    <div className="fatima-task-layout"><div className="fatima-main-column">{data?.map(t => <article className="fatima-task-card" key={t.id}>
      <div className="fatima-task-card-head"><span className="fatima-eyebrow">Dossier · {t.caseId.slice(0, 8).toUpperCase()}</span>
        <span className={`work-badge ${t.overdue && !t.completedAt ? 'work-badge--urgent' : ''}`}>{t.completedAt ? 'Terminée' : t.overdue ? 'En retard' : 'À faire'}</span></div>
      <h2><Link to={`/taches/${t.id}`}>{t.title}</Link></h2>{t.description && <p>{t.description}</p>}
      <p><Link to={`/dossiers/${t.caseId}`}>Voir le dossier</Link> · {t.assigneeName} · Priorité {priorityLabel(t.priority)}</p>
      <div className="fatima-task-card-foot"><span>Échéance · <DateText value={t.dueAt} /></span><div>
        {t.caseStatus !== 'ARCHIVED' && <>{t.completedAt ? <button onClick={() => void reopen(t.id)}>Rouvrir</button> : <button onClick={() => void complete(t.id)}>Terminer</button>}{' '}
        <Link to={`/taches/${t.id}`}>Modifier</Link>{' '}<button className="fatima-quiet-button" onClick={() => void remove(t.id)}>Supprimer</button></>}</div></div>
      </article>)}</div><aside className="fatima-side-column"><div className="fatima-info-panel"><h2>Suivi des diligences</h2>
        <p>Les tâches affichées respectent vos accès aux dossiers. Filtrez par état ou priorité pour retrouver une diligence.</p>
        <Link to="/taches/nouvelle">Créer une tâche →</Link></div></aside></div>
    <Actions><button disabled={page === 0} onClick={() => setPage(page - 1)}>Précédent</button><span>Page {page + 1}</span>
      <button disabled={!data || data.length < 50} onClick={() => setPage(page + 1)}>Suivant</button></Actions></Page>
}

export function NewTaskPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const { data: cases, error: casesError } = useLoad<Case[]>('/dossiers')
  const { data: task, error: loadError, loading } = useLoad<Task>(id ? `/taches/${id}` : null)
  const [caseId, setCaseId] = useState(params.get('caseId') ?? '')
  const { data: selectedCase } = useLoad<Case>(caseId && !cases?.some(c => c.id === caseId) ? `/dossiers/${caseId}` : null)
  const { data: candidates, error: candidatesError } = useLoad<{ userId: string; displayName: string; role: string }[]>(
    caseId ? `/dossiers/${caseId}/responsables` : null)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [dueAt, setDueAt] = useState('')
  const [assigneeId, setAssigneeId] = useState('')
  const [priority, setPriority] = useState('NORMAL')
  const [error, setError] = useState('')
  useEffect(() => {
    if (task) {
      setCaseId(task.caseId); setTitle(task.title); setDescription(task.description); setAssigneeId(task.assigneeId); setPriority(task.priority)
      if (task.dueAt) {
        const date = new Date(task.dueAt)
        setDueAt(new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16))
      } else setDueAt('')
    }
  }, [task])
  async function save(e: FormEvent) {
    e.preventDefault()
    try { await workRequest(id ? `/taches/${id}` : '/taches', id ? 'PUT' : 'POST',
      { caseId, title, description, assigneeId, priority, dueAt: dueAt ? new Date(dueAt).toISOString() : null }); navigate('/taches') }
    catch (e) { setError(String(e)) }
  }
  const caseLabel = cases?.find(c => c.id === caseId)?.title ?? selectedCase?.title ?? 'Choisissez un dossier'
  const caseArchived = task?.caseStatus === 'ARCHIVED' || cases?.find(c => c.id === caseId)?.status === 'ARCHIVED' || selectedCase?.status === 'ARCHIVED'
  return <Page title={id ? 'Modifier la diligence' : 'Créer une nouvelle diligence / tâche'}><div className="fatima-page-intro"><p>Associez la tâche à un dossier, attribuez-la et précisez sa priorité et son échéance.</p>
      <Link to="/taches">Retour aux tâches</Link></div><Message error={loadError || casesError || candidatesError || error} />
    {!id && caseArchived && <p role="alert">Ce dossier est archivé. Choisissez un dossier actif pour créer une tâche.</p>}
    {caseId && candidates?.length === 0 && !caseArchived && <p>Aucun responsable n’est affecté à ce dossier. {getProfile()?.roles.includes('cabinet_manager') &&
      <Link to={`/dossiers/${caseId}/acces`}>Attribuer un accès →</Link>}</p>}
    {id && loading ? <p>Chargement…</p> : id && !task ? null : id && caseArchived ? <section className="fatima-info-panel">
      <h2>{task?.title}</h2><p>Ce dossier est archivé. La tâche reste consultable en lecture seule.</p>
      <p>Responsable : {task?.assigneeName} · Priorité : {priorityLabel(task?.priority ?? '')}</p>
      <p>Échéance : <DateText value={task?.dueAt ?? null} /></p><p>{task?.description}</p>
    </section> : <div className="work-detail-layout"><form onSubmit={save} className="work-form work-panel">
      <section className="work-form-section"><h2>01 · Définition de la tâche & dossier lié</h2>
        <Field label="Objet de la diligence" value={title} onChange={setTitle} required maxLength={255} />
        <label>Dossier judiciaire rattaché<select required disabled={!!id} value={caseId} onChange={e => { setCaseId(e.target.value); setAssigneeId('') }}><option value="">Choisir un dossier</option>
          {cases?.filter(c => c.status !== 'ARCHIVED').map(c => <option value={c.id} key={c.id}>{c.title}</option>)}
          {selectedCase && selectedCase.status !== 'ARCHIVED' && !cases?.some(c => c.id === selectedCase.id) && <option value={selectedCase.id}>{selectedCase.title}</option>}</select></label></section>
      <section className="work-form-section"><h2>02 · Attribution & échéance</h2>
        <label>Responsable<select required value={assigneeId} onChange={e => setAssigneeId(e.target.value)}>
          <option value="">Choisir un responsable</option>{candidates?.filter(c => c.role === 'lawyer' || c.role === 'assistant').map(c =>
            <option key={c.userId} value={c.userId}>{c.displayName}{c.role === 'assistant' ? ' · Assistant' : ''}</option>)}</select></label>
        <label>Priorité<select value={priority} onChange={e => setPriority(e.target.value)}><option value="LOW">Basse</option><option value="NORMAL">Normale</option><option value="HIGH">Haute</option></select></label>
        <label>Échéance<input type="datetime-local" value={dueAt} onChange={e => setDueAt(e.target.value)} /></label></section>
      <section className="work-form-section"><h2>03 · Consignes détaillées</h2><label>Instructions et pièces attendues
        <textarea maxLength={5000} value={description} onChange={e => setDescription(e.target.value)} placeholder="Décrivez le travail à réaliser…" /></label></section>
      <div className="fatima-form-actions"><Link to="/taches">Annuler</Link><button disabled={!!caseArchived || !candidates || candidates.length === 0}>Enregistrer la tâche</button></div></form>
      <aside className="work-aside fatima-preview" aria-label="Résumé de la tâche"><span className="fatima-eyebrow">Dossier de rattachement</span><h2>{caseLabel}</h2>
        <dl><dt>Responsable</dt><dd>{candidates?.find(c => c.userId === assigneeId)?.displayName ?? 'À choisir'}</dd>
          <dt>Priorité</dt><dd>{priorityLabel(priority)}</dd><dt>Échéance</dt><dd>{dueAt ? new Date(dueAt).toLocaleString('fr') : 'Non définie'}</dd></dl></aside></div>}</Page>
}

export function DashboardPage() {
  type Metric = { available: boolean; value: number | null; unit?: string }
  type Summary = { casesByStatus: { status: string; total: number }[]; overdueTasks: number;
    hours: Metric; unpaid: Metric }
  const { data, error, loading } = useLoad<Summary>('/tableau-de-bord')
  const { data: tasks, error: taskError } = useLoad<Task[]>('/taches?status=OPEN&page=0')
  const { data: cases, error: caseError } = useLoad<Case[]>('/dossiers?page=0')
  // Chef de projet (US-28) : les indicateurs financiers viennent du contrat de synthèse.
  // Tant que billing-service ne fournit pas de données, afficher l'indisponibilité explicite.
  const activeCases = data?.casesByStatus.filter(s => s.status === 'OPEN' || s.status === 'IN_PROGRESS').reduce((sum, item) => sum + item.total, 0)
  const hours = data?.hours?.available && data.hours.value !== null ? `${data.hours.value} ${data.hours.unit ?? 'h'}` : 'Indisponible'
  const unpaid = data?.unpaid?.available && data.unpaid.value !== null ? `${data.unpaid.value} ${data.unpaid.unit ?? 'MAD'}` : 'Indisponible'
  return <Page title="Tableau de bord du cabinet"><div className="fatima-dashboard-hero"><div><span className="fatima-eyebrow">Cabinet juridique · Vue d’ensemble</span>
      <h2>Bonjour {getProfile()?.username ?? 'à vous'}, voici le point d’activité.</h2><p>Suivez vos dossiers, tâches et indicateurs disponibles.</p></div>
      <div className="fatima-hero-actions"><Link to="/taches/nouvelle">+ Nouvelle tâche</Link><Link to="/dossiers/nouveau">+ Nouveau dossier</Link></div></div>
    <Message error={error || taskError || caseError} />
    <div className="fatima-metrics fatima-metrics--four">
      <Link to="/dossiers"><span>Dossiers actifs</span><strong>{loading ? '…' : activeCases ?? '—'}</strong><small>Ouverts et en cours</small></Link>
      <Link to="/temps"><span>Heures facturables</span><strong>{loading ? '…' : hours}</strong><small>Selon les saisies disponibles</small></Link>
      <Link to="/factures"><span>Facturation / impayés</span><strong>{loading ? '…' : unpaid}</strong><small>Selon la facturation disponible</small></Link>
      <Link to="/taches"><span>Tâches en retard</span><strong>{loading ? '…' : data?.overdueTasks ?? '—'}</strong><small>Diligences à suivre</small></Link>
    </div>
    <div className="fatima-dashboard-grid"><div className="fatima-main-column">
      <section className="fatima-info-panel"><SectionHeading title="Répartition du portefeuille" action={<Link to="/dossiers">Voir les dossiers →</Link>} />
        {data?.casesByStatus.length ? <div className="fatima-status-grid">{data.casesByStatus.map(item => <div key={item.status}><StatusBadge status={item.status} /><strong>{item.total}</strong></div>)}</div>
          : <p>{loading ? 'Chargement…' : 'Aucun dossier.'}</p>}</section>
      <section className="fatima-info-panel"><SectionHeading title="Tâches prioritaires & échéances" action={<Link to="/taches">Voir les tâches →</Link>} />
        {tasks?.length ? <ul className="fatima-task-list">{tasks.slice(0, 5).map(task => <li key={task.id}><span className="fatima-task-dot" />
          <div><strong><Link to={`/taches/${task.id}`}>{task.title}</Link></strong><small>{task.assigneeName} · {priorityLabel(task.priority)} · <DateText value={task.dueAt} /></small></div>
          <span className={`work-badge ${task.overdue ? 'work-badge--urgent' : ''}`}>{task.overdue ? 'En retard' : 'À faire'}</span></li>)}</ul>
          : <p>{tasks === null ? 'Chargement…' : 'Aucune tâche ouverte.'}</p>}</section>
    </div><aside className="fatima-side-column"><section className="fatima-info-panel"><SectionHeading title="Dossiers récents" action={<Link to="/dossiers">Tous →</Link>} />
      {cases?.length ? <ul className="fatima-recent-list">{cases.slice(0, 5).map(item => <li key={item.id}><Link to={`/dossiers/${item.id}`}>{item.title}</Link><StatusBadge status={item.status} /></li>)}</ul>
        : <p>{cases === null ? 'Chargement…' : 'Aucun dossier.'}</p>}</section></aside></div></Page>
}
