import { Link } from 'react-router'
import type { DocumentItem } from './types'

type Props = { documents: DocumentItem[]; portal?: boolean; onDownload?: (id: string, name: string) => void }

export function DocumentItemsList({ documents, portal = false, onDownload }: Props) {
  if (portal) return <ul className="fatima-document-list">{documents.map(d => <li key={d.id}>
    <span className="fatima-document-icon" aria-hidden="true">▤</span>
    <div><strong>{d.name}</strong><small>{d.type} · Ajouté le {new Date(d.createdAt).toLocaleString('fr')}</small></div>
    <button type="button" onClick={() => onDownload?.(d.id, d.name)}>Télécharger</button>
  </li>)}</ul>

  return <table className="doc-table"><thead><tr><th>Nom</th><th>Type</th><th>Auteur</th><th>Date</th></tr></thead>
    <tbody>{documents.map(d => <tr key={d.id}>
      <td>{d.name}<br /><Link to={`/documents/${encodeURIComponent(d.id)}/versions`}>Versions</Link> · <Link to={`/documents/${encodeURIComponent(d.id)}/partage`}>Partage</Link> · <Link to={`/documents/${encodeURIComponent(d.id)}/commentaires`}>Commentaires</Link></td>
      <td><span className={`doc-badge doc-badge--${d.type.toLowerCase()}`}>{d.type}</span></td>
      <td>{d.author}</td><td>{new Date(d.createdAt).toLocaleDateString('fr-FR')}</td>
    </tr>)}</tbody></table>
}
