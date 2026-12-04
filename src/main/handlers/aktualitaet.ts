import { IpcMain, BrowserWindow } from 'electron'
import { dbAll, getDb, schedulePersist } from '../../db/database'
import { aktualisiereSerien, holeMedien, serienAbgleichLaeuft, LadeOptionen, MediaInfo } from './serien'
import { merkeTitel, titelSprache, waehleTitel } from './titel'

// ─────────────────────────────────────────────────────────────────────────────
// Prüfung auf Knopfdruck: Namen (alle Sprachen) und Aktualität (Status, Folgen/Kapitel/Bände,
// neue Staffeln) aller mit AniList verknüpften Titel. Spitzname, Fortschritt und Bewertung werden
// nie geschrieben; ein Originaltitel nur, wenn er der bisherige AniList-Name war. Was sich geändert
// hat, kommt als Liste zurück. Läuft nie von selbst.
// ─────────────────────────────────────────────────────────────────────────────

const PAKET = 25
const MANGA_QUERY = `
query ($ids: [Int], $page: Int) {
  Page(page: $page, perPage: ${PAKET}) {
    media(id_in: $ids, type: MANGA) { id type status chapters volumes title { romaji english native } }
  }
}
`

export interface AktualitaetAenderung { entryId: number; titel: string; punkte: string[] }
export interface AktualitaetErgebnis { geprueft: number; aenderungen: AktualitaetAenderung[]; laeuftBereits?: boolean }

type Zeile = Record<string, unknown>

const STATUS_TEXT: Record<string, string> = {
  FINISHED: 'abgeschlossen', RELEASING: 'läuft jetzt', NOT_YET_RELEASED: 'angekündigt',
  CANCELLED: 'abgesetzt', HIATUS: 'pausiert',
}

function stand() {
  return {
    eintraege: dbAll('SELECT * FROM entries'),
    staffeln: dbAll('SELECT * FROM watch_order ORDER BY entry_id, position'),
    cache: new Map(dbAll('SELECT anilist_id, romaji, english, japanisch FROM titel_cache').map(r => [r.anilist_id as number, r as any])),
  }
}

/** Was sich zwischen zwei Ständen geändert hat, je Eintrag in Worten */
function vergleiche(vorher: ReturnType<typeof stand>, nachher: ReturnType<typeof stand>): AktualitaetAenderung[] {
  const sprache = titelSprache()
  const name = (s: ReturnType<typeof stand>, titel: unknown, id: unknown) =>
    waehleTitel(titel as string, s.cache.get(id as number), sprache) ?? 'Ohne Titel'
  const alt = new Map(vorher.eintraege.map(e => [e.id as number, e]))
  const ergebnis: AktualitaetAenderung[] = []
  for (const e of nachher.eintraege) {
    const v = alt.get(e.id as number)
    if (!v) continue
    const punkte: string[] = []
    const nameAlt = name(vorher, v.title, v.anilist_id)
    const nameNeu = name(nachher, e.title, e.anilist_id)
    if (nameAlt !== nameNeu) punkte.push(`Name: „${nameAlt}“ → „${nameNeu}“`)
    else if (v.title !== e.title) punkte.push(`Originalname: „${v.title}“ → „${e.title}“`)
    for (const [feld, wort] of [['total_episodes', 'Folgen'], ['total_chapters', 'Kapitel'], ['total_volumes', 'Bände']]) {
      if (v[feld] !== e[feld]) punkte.push(`${wort}: ${v[feld] ?? '?'} → ${e[feld] ?? '?'}`)
    }
    if (v.status === 'completed' && e.status === 'ongoing') punkte.push('Wieder auf „Laufend“ (Neues zum Schauen)')

    const zeilenAlt = new Map(vorher.staffeln.filter(z => z.entry_id === e.id).map(z => [z.related_anilist_id as number, z]))
    // Ohne bisherige Watch-Order gibt es nichts zu vergleichen
    if (zeilenAlt.size) for (const z of nachher.staffeln.filter(w => w.entry_id === e.id)) {
      const a: Zeile | undefined = zeilenAlt.get(z.related_anilist_id as number)
      const wer = name(nachher, z.title, z.related_anilist_id)
      const status = STATUS_TEXT[String(z.media_status)]
      if (!a) { punkte.push(`Neu in der Reihe: ${wer}${status ? ` (${status})` : ''}`); continue }
      const teile: string[] = []
      if (a.media_status && a.media_status !== z.media_status && status) teile.push(status)
      if (a.total_episodes !== z.total_episodes) teile.push(`Folgen ${a.total_episodes ?? '?'} → ${z.total_episodes ?? '?'}`)
      if (a.aired_episodes != null && Number(z.aired_episodes) > Number(a.aired_episodes)) teile.push(`${z.aired_episodes} Folgen erschienen`)
      if (teile.length) punkte.push(`${wer}: ${teile.join(', ')}`)
    }
    if (punkte.length) ergebnis.push({ entryId: e.id as number, titel: nameNeu, punkte })
  }
  return ergebnis.sort((a, b) => a.titel.localeCompare(b.titel, 'de'))
}

let laeuft = false

export async function pruefeAktualitaet(win: BrowserWindow | null, lade: LadeOptionen = {}): Promise<AktualitaetErgebnis> {
  const belegt = { geprueft: 0, aenderungen: [], laeuftBereits: true }
  if (laeuft || serienAbgleichLaeuft()) return belegt
  laeuft = true
  try {
    const opt: LadeOptionen = { ...lade, paket: PAKET }
    const mangaIds = dbAll("SELECT anilist_id FROM entries WHERE type = 'MANGA' AND anilist_id IS NOT NULL").map(r => r.anilist_id as number)
    const manga = new Map<number, MediaInfo>()
    await holeMedien(mangaIds, manga, new Set(), { ...opt, query: MANGA_QUERY })

    const anime = new Map<number, MediaInfo>()
    const hatAnime = dbAll("SELECT 1 FROM entries WHERE type = 'ANIME' AND anilist_id IS NOT NULL LIMIT 1").length > 0
    if (hatAnime && mangaIds.length) await new Promise(r => setTimeout(r, lade.wartezeit ?? 2100))
    if (serienAbgleichLaeuft()) return belegt
    let vorher = null as ReturnType<typeof stand> | null
    await aktualisiereSerien(win, { alle: true, cache: anime, lade: opt, vorSchreiben: () => { vorher = stand() } })
    const alt = vorher ?? stand()

    // Ab hier synchron: Namen übernehmen, Manga-Zahlen nachziehen
    const medien = new Map<number, MediaInfo>()
    for (const m of anime.values()) for (const k of m.relations?.edges ?? []) medien.set(k.node.id, k.node)
    for (const m of [...anime.values(), ...manga.values()]) medien.set(m.id, m)

    const db = getDb()
    db.run('BEGIN TRANSACTION')
    try {
      for (const [id, m] of medien) merkeTitel(id, m.title)
      // Nur ersetzen, was bisher genau der AniList-Name war (eigene Schreibweisen bleiben)
      const neuerName = (titel: unknown, id: unknown) => {
        const romaji = medien.get(id as number)?.title?.romaji
        return romaji && romaji !== titel && alt.cache.get(id as number)?.romaji === titel ? romaji : null
      }
      for (const e of dbAll('SELECT * FROM entries WHERE anilist_id IS NOT NULL')) {
        const titel = neuerName(e.title, e.anilist_id)
        if (titel) db.run('UPDATE entries SET title = ? WHERE id = ?', [titel, e.id as number])
        const m = manga.get(e.anilist_id as number)
        if (!m || e.type !== 'MANGA') continue
        for (const [feld, wert, fortschritt] of [
          ['total_chapters', m.chapters, e.progress_chapters], ['total_volumes', m.volumes, e.progress_volumes],
        ] as const) {
          // Unbekannt bei AniList oder kleiner als der eigene Stand → stehen lassen
          if (wert != null && wert !== e[feld] && wert >= Number(fortschritt ?? 0)) {
            db.run(`UPDATE entries SET ${feld} = ? WHERE id = ?`, [wert, e.id as number])
          }
        }
      }
      for (const z of dbAll('SELECT entry_id, related_anilist_id, title FROM watch_order')) {
        const titel = neuerName(z.title, z.related_anilist_id)
        if (titel) db.run('UPDATE watch_order SET title = ? WHERE entry_id = ? AND related_anilist_id = ?',
          [titel, z.entry_id as number, z.related_anilist_id as number])
      }
      db.run('COMMIT')
    } catch (e) {
      db.run('ROLLBACK')
      throw e
    }
    schedulePersist()

    const aenderungen = vergleiche(alt, stand())
    if (aenderungen.length && win && !win.isDestroyed()) {
      win.webContents.send('serien:aktualisiert', { aenderungen: [], zurueckAufBeendet: [], geaendert: aenderungen.map(a => a.entryId) })
    }
    const geprueft = alt.eintraege.filter(e => manga.has(e.anilist_id as number) || anime.has(e.anilist_id as number)).length
    return { geprueft, aenderungen }
  } finally {
    laeuft = false
  }
}

export function registerAktualitaetHandlers(ipcMain: IpcMain) {
  ipcMain.handle('anilist:pruefen', event => pruefeAktualitaet(BrowserWindow.fromWebContents(event.sender)))
}
