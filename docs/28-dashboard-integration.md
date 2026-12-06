# US-28 — Raccord des indicateurs du tableau de bord

Le frontend appelle uniquement `GET /api/tableau-de-bord` sur le BFF. Le BFF
demande à `case-service` la répartition des dossiers et les tâches en retard,
puis transmet le même jeton Keycloak à `billing-service` pour les deux métriques
restantes. Il ne calcule aucun montant financier.

## Contrat attendu de billing-service

`GET /internal/billing/tableau-de-bord` doit répondre en JSON, pour le cabinet
et les dossiers autorisés de l'utilisateur authentifié :

```json
{
  "hours": { "available": true, "value": 42.5, "unit": "h" },
  "unpaid": { "available": true, "value": 7500.00, "unit": "MAD" }
}
```

`hours` correspond au total d'heures facturables selon les saisies de temps
persistées. `unpaid` correspond au total des factures validées et non payées,
dans la devise MAD. Une valeur nulle est un vrai zéro uniquement si la source
est opérationnelle et a calculé le total ; sinon la métrique doit porter
`available: false` et `value: null`. Le service doit filtrer par cabinet et par
droits d'accès côté serveur, sans faire confiance à un identifiant fourni par
le navigateur.

Le BFF attend au plus deux secondes. Si le service ne répond pas, renvoie une
erreur ou un JSON invalide, les métriques correspondantes restent
`available: false`, tandis que les statistiques dossiers/tâches restent
consultables. Le frontend affiche alors « Indisponible ».

Le service de facturation actuel est encore un squelette ; cet endpoint et ses
données sources doivent être livrés par le module temps/facturation avant que
les deux cartes affichent des chiffres réels.
