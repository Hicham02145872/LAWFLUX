import { useEffect, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'
import { Page } from '../../shared/Page'
import { grantCaseAccess, listCaseGrants, revokeCaseAccess, type CaseAccessKind, type CaseGrant } from './caseAccessApi'
import { workRequest } from './workApi'

type Candidate = { userId: string; displayName: string; role: 'lawyer' | 'client' }

export function CaseAccessPage() {
  const { id } = useParams()
  const [grants, setGrants] = useState<CaseGrant[]>([])
  const [candidates, setCandidates] = useState<Candidate[]>([])
  const [userId, setUserId] = useState('')
  const [kind, setKind] = useState<CaseAccessKind>('STAFF')
  const [shareWithClient, setShareWithClient] = useState(false)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!id) return
    const controller = new AbortController()
    setLoading(true)
    listCaseGrants(id, controller.signal)
      .then(setGrants)
      .catch(e => { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Chargement impossible.') })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [id])

  useEffect(() => {
    if (!id) return
    workRequest<Candidate[]>(`/dossiers/${encodeURIComponent(id)}/candidats`)
      .then(setCandidates).catch(e => setError(String(e)))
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

  return <Page title="Accès au dossier">
    <p><Link to={`/dossiers/${id}`}>Retour au dossier</Link></p>
    {error && <p role="alert">{error}</p>}
    <h2>Personnes autorisées</h2>
    {loading ? <p>Chargement…</p> : grants.length === 0 ? <p>Aucun accès attribué.</p> :
      <ul>{grants.map(grant => <li key={`${grant.kind}-${grant.userId}`}>
        {candidates.find(candidate => candidate.userId === grant.userId)?.displayName ?? grant.userId} · {grant.kind === 'STAFF' ? 'Équipe' : 'Client'} · depuis le {new Date(grant.grantedAt).toLocaleDateString('fr')}{' '}
        <button type="button" disabled={busy} onClick={() => remove(grant)}>Retirer l’accès</button>
      </li>)}</ul>}
    <h2>Attribuer un accès</h2>
    <form onSubmit={add} className="case-access-form">
      <label>Type d’accès
        <select value={kind} onChange={event => { setKind(event.target.value as CaseAccessKind); setUserId('') }}>
          <option value="STAFF">Équipe</option><option value="CLIENT">Client</option>
        </select>
      </label>
      <label>Personne
        <select required value={userId} onChange={event => setUserId(event.target.value)}>
          <option value="">Choisir</option>
          {candidates.filter(c => c.role === (kind === 'CLIENT' ? 'client' : 'lawyer'))
            .map(c => <option key={c.userId} value={c.userId}>{c.displayName}</option>)}
        </select>
      </label>
      {kind === 'CLIENT' && <label><input type="checkbox" checked={shareWithClient}
        onChange={event => setShareWithClient(event.target.checked)} /> Autoriser explicitement ce client à consulter le dossier</label>}
      <button disabled={busy || loading}>Attribuer</button>
    </form>
  </Page>
}
