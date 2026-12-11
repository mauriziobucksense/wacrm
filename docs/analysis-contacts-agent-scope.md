# Analisi: Contacts - Filtro per Agent

> Data: 2025  
> Stato: In attesa di decisioni prima dell'implementazione

---

## Obiettivo

Mostrare agli agenti (role=agent, viewer) solo i contatti "loro" e quelli
non assegnati a nessuno, con eccezione per owner e admin che vedono tutto.
Comportamento analogo a quanto implementato per l'Inbox (scoped fetch).

---

## Struttura dati — il punto centrale

La tabella `contacts` **non ha** un campo `assigned_agent_id`.

Il concetto di "agente responsabile di un contatto" esiste solo
**indirettamente** tramite la tabella `conversations`:

```
conversations.contact_id        → contacts.id  (FK)
conversations.assigned_agent_id → chi gestisce quella conversazione
```

Dal migration 036 esiste un vincolo UNIQUE su `(account_id, contact_id)`:
ogni contatto ha **esattamente una conversazione** per account.

La domanda "questo contatto è mio o unassigned?" si traduce in:
> "la conversazione di questo contatto è assegnata a me, oppure non è assegnata a nessuno?"

---

## Differenze rispetto all'Inbox

Nell'Inbox `assigned_agent_id` è una colonna della stessa tabella interrogata
(`conversations`). Il filtro `.or()` è immediato e non richiede JOIN.

Nei Contacts il dato richiede un JOIN aggiuntivo con `conversations` per
portare `assigned_agent_id` nel result set. Le opzioni tecniche sono:

### Opzione A — JOIN inline via PostgREST (non praticabile)
```
supabase.from('contacts')
  .select('*, conversations(assigned_agent_id)')
  .or('conversations.assigned_agent_id.is.null,...', { foreignTable: 'conversations' })
```
PostgREST non supporta condizioni `.or()` su foreign table embed come
filtro della row esterna. **Non praticabile.**

### Opzione B — Nuova stored procedure PostgreSQL ✅ (approccio consigliato)
Pattern già presente nel codebase (migration 025 `filter_contacts_by_tags`).
Creare una funzione RPC che fa il JOIN `contacts → conversations ON contact_id`,
filtra su `assigned_agent_id IS NULL OR = p_user_id`, e incorpora anche
ricerca testuale e filtro tag.

Signature ipotetica:
```sql
filter_contacts_by_agent(
  p_user_id UUID,      -- NULL per admin/owner (nessuno scope)
  p_tag_ids  UUID[],
  p_search   TEXT,
  p_limit    INT,
  p_offset   INT
)
```

### Opzione C — Filtro a due step client-side (non scalabile)
Fetch degli id di conversazioni scoped, poi `.in('id', contactIds)` su contacts.
Cade nello stesso problema documentato nel migration 025: IN con molti id
satura l'URL e la paginazione non funziona correttamente.

---

## Complicazione: contatti senza conversazione

Non tutti i contatti hanno una conversazione associata. I contatti possono
essere creati manualmente o via import CSV prima che esista una conversazione.

In quel caso il JOIN con `conversations` restituisce `NULL` su `assigned_agent_id`.

**Decisione necessaria:** un contatto senza conversazione è da considerare
"unassigned" (visibile all'agent) oppure da nascondere?

| JOIN type  | Comportamento                                              |
|------------|------------------------------------------------------------|
| LEFT JOIN  | Contatti senza conv → `assigned_agent_id = NULL` → visibili |
| INNER JOIN | Contatti senza conv → esclusi dalla vista degli agent       |

Logicamente un contatto senza conversazione è "non ancora contattato",
non "di qualcun altro" — il LEFT JOIN (trattarlo come unassigned) sembra
la scelta più naturale per un CRM.

---

## Impatto sui percorsi di fetch (due path)

La pagina Contacts (`src/app/(dashboard)/contacts/page.tsx`) ha **due**
path di fetch alternativi (righe 143–190):

### Path 1 — Tag filter attivo
Usa la RPC `filter_contacts_by_tags` (migration 025).  
Per aggiungere lo scope agent, questa stored procedure va riscritta o
sostituita da una nuova funzione che incorpora anche il JOIN con `conversations`.

### Path 2 — Solo ricerca testuale (nessun tag)
Query diretta: `supabase.from('contacts').select(...).or(searchFilter)`.  
Va anch'essa sostituita con una RPC, perché il JOIN su `conversations`
non è esprimibile inline via PostgREST.

**In entrambi i path serve passare per una stored procedure.**

---

## Confronto con l'Inbox

| Voce                                      | Inbox  | Contacts       |
|-------------------------------------------|--------|----------------|
| Campo `assigned` già nella tabella        | Sì     | No (JOIN)      |
| Filtro inline `.or()`                     | Sì     | No             |
| Stored procedure necessaria               | No     | Sì (nuova migrazione DB) |
| Path di fetch da modificare               | 1      | 2              |
| Caso edge "senza conversazione"           | N/A    | Da decidere    |
| Complessità totale                        | Bassa  | Media-Alta     |

---

## File da modificare (stima, soggetta a decisioni)

| File | Tipo modifica |
|------|---------------|
| `supabase/migrations/NNN_filter_contacts_scoped.sql` | Nuova migrazione (RPC) |
| `src/app/(dashboard)/contacts/page.tsx` | Sostituire i due path di fetch con la nuova RPC + guard `profileLoading` |
| `src/lib/contacts/search-filter.ts` | Eventuale adeguamento se la ricerca viene spostata nella RPC |
| `messages/en.json` (+ es, pt, ko) | Eventuale nuova chiave i18n se si aggiunge un toggle visuale |

---

## Decisioni necessarie prima di procedere

1. **Contatti senza conversazione**: visibili agli agent (LEFT JOIN, trattati
   come unassigned) o nascosti (INNER JOIN)?

2. **Struttura della stored procedure**: estendere `filter_contacts_by_tags`
   aggiungendo il parametro agent scope, oppure creare una nuova funzione
   unificata che gestisce search + tag + agent scope in un unico punto?
   La seconda opzione è più pulita ma richiede una nuova migrazione.

3. **Comportamento sempre attivo o opzionale**: il filtro agent sui Contacts
   deve essere SEMPRE attivo (come nell'Inbox, default permanente per agent)
   oppure l'agent può scegliere di vedere tutti i contatti dell'account?

---

## Riferimenti nel codice

- `src/app/(dashboard)/contacts/page.tsx` — pagina Contacts, righe 127–229 (fetch)
- `supabase/migrations/025_filter_contacts_by_tags.sql` — pattern RPC da replicare
- `supabase/migrations/036_conversation_contact_dedup.sql` — vincolo UNIQUE (account_id, contact_id)
- `supabase/migrations/001_initial_schema.sql` riga 145 — `conversations.assigned_agent_id`
- `src/hooks/use-auth.tsx` — `useAuth()`, espone `user`, `accountRole`, `profileLoading`
- `src/lib/auth/roles.ts` — `hasMinRole()` per il check owner/admin
