import { useEffect, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'
import { Page } from '../../shared/Page'
import { grantCaseAccess, listCaseGrants, revokeCaseAccess, type CaseAccessKind, type CaseGrant } from './caseAccessApi'
import { workRequest } from './workApi'
import './fatima.css'

type Candidate = { userId: string; displayName: string; role: 'lawyer' | 'assistant' | 'client' }

export function CaseAccessPage() {
  const { id } = useParams()
  const [grants, setGrants] = useState<CaseGrant[]>([])
  const [candidates, setCandidates] = useState<Candidate[]>([])
  const [userId, setUserId] = useState('')
  const [kind, setKind] = useState<CaseAccessKind>('STAFF')
  const [shareWithClient, setShareWithClient] = useState(false)
  const [loading, setLoading] = useState(true)
  const [candidatesLoading, setCandidatesLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [candidatesError, setCandidatesError] = useState('')

  useEffect(() => {
    if (!id) return
    const controller = new AbortController()
    setGrants([])
    setError('')
    setLoading(true)
    listCaseGrants(id, controller.signal)
      .then(setGrants)
      .catch(e => { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Chargement impossible.') })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [id])

  useEffect(() => {
    if (!id) return
    let active = true
    setCandidates([])
    setCandidatesError('')
    setCandidatesLoading(true)
    workRequest<Candidate[]>(`/dossiers/${encodeURIComponent(id)}/candidats`)
      .then(items => { if (active) setCandidates(items) })
      .catch(e => { if (active) setCandidatesError(String(e)) })
      .finally(() => { if (active) setCandidatesLoading(false) })
    return () => { active = false }
  }, [id])

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!id || !userId.trim() || (kind === 'CLIENT' && !shareWithClient)) return
    setBusy(true)
    setError('')
    try {
      await grantCaseAccess(id, userId.trim(), kind)
      setGrants(await listCaseGrants(id))
      setUserId('')
      setShareWithClient(false)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Affectation impossible.')
    } finally {
      setBusy(false)
    }
  }

  async function remove(grant: CaseGrant) {
    if (!id) return
    setBusy(true)
    setError('')
    try {
      await revokeCaseAccess(id, grant.userId, grant.kind)
      setGrants(await listCaseGrants(id))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Révocation impossible.')
    } finally {
      setBusy(false)
    }
  }

  return <Page title="Accès & habilitations du dossier">
    <div className="fatima-page-intro"><p>Gérez les collaborateurs affectés et les accès explicitement accordés au client.</p><Link to={`/dossiers/${id}`}>Retour au dossier</Link></div>
    {error && <p role="alert">{error}</p>}
    <div className="fatima-metrics fatima-metrics--three"><div><span>Membres du cabinet</span><strong>{loading ? '…' : grants.filter(g => g.kind === 'STAFF').length}</strong></div>
      <div><span>Clients autorisés</span><strong>{loading ? '…' : grants.filter(g => g.kind === 'CLIENT').length}</strong></div>
      <div><span>Accès actifs</span><strong>{loading ? '…' : grants.length}</strong></div></div>
    <div className="fatima-access-layout"><div className="fatima-main-column"><section className="fatima-info-panel"><h2>Intervenants internes du cabinet</h2>
      {loading ? <p>Chargement…</p> : grants.filter(g => g.kind === 'STAFF').length === 0 ? <p>Aucun membre affecté.</p> :
        <ul className="fatima-access-list">{grants.filter(g => g.kind === 'STAFF').map(grant => <li key={`${grant.kind}-${grant.userId}`}>
          <span className="fatima-initials">{(candidates.find(c => c.userId === grant.userId)?.displayName ?? 'M').slice(0, 2).toUpperCase()}</span>
          <div><strong>{candidates.find(c => c.userId === grant.userId)?.displayName ?? grant.userId}</strong><small>Depuis le {new Date(grant.grantedAt).toLocaleDateString('fr')}</small></div>
          <button type="button" className="fatima-quiet-button" disabled={busy} onClick={() => remove(grant)}>Retirer</button></li>)}</ul>}</section>
      <section className="fatima-info-panel"><h2>Accès client au dossier</h2>
        {loading ? <p>Chargement…</p> : grants.filter(g => g.kind === 'CLIENT').length === 0 ? <p>Aucun client autorisé.</p> :
          <ul className="fatima-access-list">{grants.filter(g => g.kind === 'CLIENT').map(grant => <li key={`${grant.kind}-${grant.userId}`}>
            <span className="fatima-initials">{(candidates.find(c => c.userId === grant.userId)?.displayName ?? 'C').slice(0, 2).toUpperCase()}</span>
            <div><strong>{candidates.find(c => c.userId === grant.userId)?.displayName ?? grant.userId}</strong><small>Partagé depuis le {new Date(grant.grantedAt).toLocaleDateString('fr')}</small></div>
            <button type="button" className="fatima-quiet-button" disabled={busy} onClick={() => remove(grant)}>Retirer</button></li>)}</ul>}</section></div>
      <aside className="fatima-side-column"><div className="fatima-info-panel"><h2>Attribuer un accès</h2>
    {candidatesLoading && <p>Chargement des personnes…</p>}
    {candidatesError && <p role="alert">{candidatesError}</p>}
    {!candidatesLoading && !candidatesError && candidates.filter(c => kind === 'CLIENT' ? c.role === 'client' : c.role !== 'client').length === 0
      && <p>Aucune personne disponible pour ce type d’accès.</p>}
    <form onSubmit={add} className="case-access-form fatima-access-form">
      <label>Type d’accès
        <select value={kind} onChange={event => { setKind(event.target.value as CaseAccessKind); setUserId('') }}>
          <option value="STAFF">Équipe</option><option value="CLIENT">Client</option>
        </select>
      </label>
      <label>Personne
        <select required value={userId} onChange={event => setUserId(event.target.value)}>
          <option value="">Choisir</option>
          {candidates.filter(c => kind === 'CLIENT' ? c.role === 'client' : c.role !== 'client')
            .map(c => <option key={c.userId} value={c.userId}>{c.displayName}{c.role === 'assistant' ? ' · Assistant' : ''}</option>)}
        </select>
      </label>
      {kind === 'CLIENT' && <label><input type="checkbox" checked={shareWithClient}
        onChange={event => setShareWithClient(event.target.checked)} /> Autoriser explicitement ce client à consulter le dossier</label>}
      <button disabled={busy || loading || candidatesLoading || !!candidatesError || !userId || (kind === 'CLIENT' && !shareWithClient)}>Attribuer</button>
    </form></div><div className="fatima-security-note"><strong>Confidentialité du dossier</strong><p>L’accès du client n’est créé qu’après votre autorisation explicite. Les notes internes ne sont jamais partagées avec lui.</p></div></aside></div>
  </Page>
}
