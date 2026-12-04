// Einzige Stelle, an der die Oberfläche auf Daten zugreift.
// Am PC reicht sie die Electron-Brücke (preload.ts → Main-Prozess) durch. Eine Handy-Version
// liefert hier eine eigene Umsetzung derselben Schnittstelle (z. B. Datenbank im Browser) –
// alle Seiten und Komponenten bleiben dabei unverändert.
import type { Entry, EntryStatus, MehrfachAktion, MehrfachErgebnis, AchievementUebersicht, NeuesAchievement } from '../types'
import type { AusgeblendeterVorschlag, VorschlagAntwort } from '../types'

export interface CustomListMitEintraegen {
  id: number
  name: string
  created_at: string
  entries?: Array<{ entry_id: number }>
}

export interface SuchTreffer {
  id: number
  titel: string
  format: string | null
  folgen: number | null
  jahr: number | null
  status: string | null
  cover: string | null
}

export interface VerknuepfungVorschau {
  haupt: { id: number; titel: string | null; format: string | null; folgen: number | null; jahr: number | null }
  staffeln: Array<{ id: number; titel: string | null; relation: string; format: string | null; folgen: number | null; gesehen: number; neu: boolean; nebengeschichte: boolean }>
  alt: { schicksal: 'gleich' | 'drin' | 'neben' | 'weg'; titel: string | null }
}

export interface Verdacht {
  entryId: number
  titel: string
  nickname: string | null
  gruende: string[]
  vorschlagId: number | null
  vorschlagTitel: string | null
}
export interface PruefErgebnis { zeit: string; geprueft: number; verdaechtig: Verdacht[] }

export interface FortschrittErgebnis {
  entry: Entry
  keinZiel?: boolean
  beschreibung?: string
  rueckgaengig?: string
  fertigVorschlag?: boolean
}

export interface WeiterschauenEintrag {
  entry_id: number
  title: string
  /** Titel in der gewählten Titelsprache (Original, wenn nicht bekannt) */
  anzeige_titel?: string | null
  cover_url: string | null
  staffel: string | null
  gesehen: number
  verfuegbar: number
  total: number | null
  laeuft: boolean
}

export interface SyncStatus {
  verbunden: boolean
  passwortGesetzt: boolean
  laeuft: boolean
  letzterAbgleich: string | null
  fehler: string | null
  konto: string | null
}

export interface StartInfo {
  willkommenGesehen: boolean
  eintraege: number
  ersterStart: string | null
  letzteSicherung: string | null
  erinnertAm: string | null
}

type Abmelden = () => void

export interface TrackerApi {
  // Einträge
  getEntries(): Promise<Entry[]>
  getEntry(id: number): Promise<Entry>
  createEntry(data: Partial<Entry>): Promise<Entry & { schonVorhanden?: boolean }>
  updateEntry(id: number, data: Partial<Entry>): Promise<Entry>
  deleteEntry(id: number): Promise<{ success: boolean; rueckgaengig: string | null }>
  setAbo(id: number, abonniert: boolean): Promise<Entry>
  aendereFortschritt(id: number, delta: 1 | -1): Promise<FortschrittErgebnis | null>
  getWeiterschauen(): Promise<WeiterschauenEintrag[]>
  /** „Noch einmal schauen/lesen" (nur bei Beendet): Fortschritt auf 0, Wiederholung +1; token für Rückgängig (10 Min.) */
  wiederholen(id: number): Promise<{ entry: Entry; token: string } | { fehler: string }>
  rueckgaengig(token: string): Promise<{ success: boolean }>
  mehrere(ids: number[], aktion: MehrfachAktion): Promise<MehrfachErgebnis>
  verknuepfungSuchen(text: string): Promise<SuchTreffer[]>
  verknuepfungVorschau(entryId: number, anilistId: number): Promise<VerknuepfungVorschau | { fehler: string }>
  verknuepfungAnwenden(entryId: number, anilistId: number): Promise<{ entry: Entry | null; token: string; staffeln: number } | { fehler: string }>
  staffelHinzufuegen(entryId: number, anilistId: number, wo: 'vorgaenger' | 'nachfolger'): Promise<{ token: string; items: any[] } | { fehler: string }>
  verknuepfungenPruefen(): Promise<PruefErgebnis>
  verknuepfungenErgebnis(): Promise<PruefErgebnis | null>
  verknuepfungIgnorieren(entryId: number): Promise<{ success: boolean }>

  // Eigene Listen
  getLists(): Promise<CustomListMitEintraegen[]>
  createList(name: string): Promise<CustomListMitEintraegen>
  renameList(id: number, name: string): Promise<{ success: boolean }>
  deleteList(id: number): Promise<{ success: boolean }>
  addToList(listId: number, entryId: number): Promise<{ success: boolean }>
  removeFromList(listId: number, entryId: number): Promise<{ success: boolean }>

  // News und Serien-Abgleich
  getNews(): Promise<any[]>
  getNewsUnseenCount(): Promise<number>
  markAllNewsSeen(): Promise<{ success: boolean }>
  refreshNews(): Promise<{ success: boolean }>
  syncSerien(): Promise<unknown>
  getNeueStaffeln(): Promise<any[]>
  onSerienAktualisiert(cb: (daten: any) => void): Abmelden

  // Einstellungen, Statistik, Achievements
  getMeta(key: string): Promise<string | null>
  setMeta(key: string, value: string): Promise<unknown>
  /** Nur PC: Fenster-/Taskleistensymbol auf das gewählte Logo setzen */
  fensterLogo?(id: string): Promise<unknown>
  /** Nur PC: Fenster neu laden – Seiten rufen stattdessen neuLaden() auf */
  fensterNeuLaden?(): Promise<unknown>
  getStats(): Promise<any>
  getStreaming(entryId: number): Promise<{ links: Array<{ site: string; url: string; language: string | null; color: string | null }>; geprueft: string | null; offline: boolean }>
  oeffneStreaming(url: string): Promise<boolean>
  getAchievements(): Promise<AchievementUebersicht>
  pruefeAchievements(): Promise<unknown>
  onAchievementNeu(cb: (neu: NeuesAchievement[]) => void): Abmelden

  // AniList
  searchAniList(query: string, type: string): Promise<any>
  abgleichAniList(): Promise<any>
  /** Namen und Aktualität aller verknüpften Titel prüfen (nur auf Knopfdruck) */
  pruefeAktualitaet(): Promise<import('../main/handlers/aktualitaet').AktualitaetErgebnis>
  onAbgleichFortschritt(cb: (p: { aktuell: number; gesamt: number; titel: string }) => void): Abmelden

  // Vorschläge („✨ Für dich“): höchstens einmal am Tag neu berechnet, außer mit neuBerechnen
  getVorschlaege(neuBerechnen?: boolean): Promise<VorschlagAntwort>
  /** „Kein Interesse“ – wird mit den anderen Geräten abgeglichen */
  vorschlagAusblenden(anilistId: number): Promise<void>
  getAusgeblendeteVorschlaege(nachladen?: boolean): Promise<AusgeblendeterVorschlag[]>
  vorschlagEinblenden(anilistId: number): Promise<void>

  // Watch-Order
  getWatchOrder(entryId: number): Promise<any[]>
  getAniListRelations(anilistId: number): Promise<any[]>
  saveWatchOrder(entryId: number, items: unknown[], quelle?: 'auto'): Promise<{ success: boolean; status: EntryStatus | null; items: any[] }>
  deleteWatchOrder(entryId: number): Promise<{ success: boolean }>

  // Abgleich PC ↔ Handy über Google Drive
  syncStatus(): Promise<SyncStatus>
  syncVerbinden(): Promise<SyncStatus>
  syncPasswort(passwort: string): Promise<{ ok: boolean; neu?: boolean; fehler?: string }>
  syncJetzt(): Promise<SyncStatus>
  syncTrennen(): Promise<SyncStatus>
  /** Nach dem Verbinden: Konto und ob dort schon eine Sicherung liegt; null bei Fehler */
  syncKonto(): Promise<{ konto: string | null; hatSicherung: boolean } | null>

  // Begrüßung beim ersten Start, Erinnerung an die Sicherung
  startInfo(): Promise<StartInfo>
  startMerke(was: 'willkommen' | 'erinnert'): Promise<{ success: boolean }>
  /** Nur Handy: schützt der Browser den Speicher vor automatischem Löschen? (null = unbekannt) */
  speicherDauerhaft?(): Promise<boolean | null>

  // Dateien (PC: Windows-Dialoge, Handy: Dateiauswahl bzw. Download)
  exportStarten(opts: unknown): Promise<any>
  importCsv(): Promise<any>

  // Import per AniList-Benutzername und aus anderer App (MyAnimeList-XML, CSV): erst prüfen (Trockenlauf), dann importieren
  importAnilist(opts: { benutzer: string; anime: boolean; manga: boolean }): Promise<ImportPruefung | ImportFehler>
  importDatei(): Promise<(ImportPruefung & { format: string; zuordnung: Array<{ spalte: string; feld: string }> }) | ImportFehler | { abgebrochen: true }>
  importUebernehmen(nummern: number[]): Promise<ImportPruefung | ImportFehler>
  importStarten(): Promise<{ ergebnis: { angelegt: number; vorhanden: number; staffeln: number } } | ImportFehler>
  importAbbrechen(): Promise<boolean>
  importLetzter(): Promise<{ zeit: string; quelle: string; anzahl: number } | null>
  importZurueck(): Promise<{ geloescht: number } | ImportFehler>
  onImportFortschritt(cb: (p: { phase: string; aktuell: number; gesamt: number }) => void): () => void

  // Komplette Sicherung: wählen prüft die Datei, einspielen ersetzt danach den Stand
  sicherungErstellen(): Promise<{ success: boolean; pfad?: string }>
  sicherungWaehlen(): Promise<{ abgebrochen?: boolean; fehler?: string; info?: SicherungInfo }>
  sicherungEinspielen(): Promise<{ fehler?: string; info?: SicherungInfo }>
  /** Stand vor der letzten Wiederherstellung (Sicherheitskopie) samt Vergleich; null = keiner da */
  sicherungVorher(): Promise<SicherungInfo | null>
  /** Spielt die Sicherheitskopie wieder ein („Rückgängig“); der Stand davor wird zur neuen Kopie */
  sicherungZurueckholen(): Promise<{ fehler?: string; info?: SicherungInfo }>
  /** Nur Handy: automatische Kopien im Browser-Speicher, neueste zuerst; geladenAus = Datum der Kopie,
   *  mit der gestartet wurde, weil der Hauptstand beschädigt war (sonst null) */
  lokaleKopien?(): Promise<{ kopien: LokaleKopie[]; geladenAus: string | null }>
  /** Nur Handy: Kopie prüfen und mit dem aktuellen Stand vergleichen (für die Rückfrage) */
  lokaleKopiePruefen?(nr: number): Promise<{ fehler?: string; info?: SicherungInfo }>
  lokaleKopieEinspielen?(nr: number): Promise<{ fehler?: string; info?: SicherungInfo }>
}

export interface SicherungInfo {
  erstellt: string
  eintraege: number
  listen: number
  achievements: number
  /** Vergleich mit dem aktuellen Stand */
  aktuell?: number
  /** jetzt vorhanden, in der Sicherung nicht enthalten → gingen verloren */
  fehlen?: number
  fehlendeTitel?: string[]
  /** nur in der Sicherung, kämen hinzu */
  neu?: number
}

export interface LokaleKopie {
  nr: number
  erstellt: string
  eintraege: number
}

export const api: TrackerApi = (window as any).api

/** Was die aktuelle Plattform kann */
export const kann = {
  dateien: typeof (window as any).api?.importCsv === 'function',
}
/** Läuft gerade die Handy-Version (Web-App) statt der PC-App? */
export const istHandyApp = (window as any).api?.istHandy === true

/** Lädt die ganze Oberfläche frisch (z. B. nach einer Wiederherstellung). Am PC über den Main-Prozess,
 *  weil der Navigationsschutz (will-navigate) dort ein location.reload() aus der Seite verhindert. */
export function neuLaden() {
  if (api.fensterNeuLaden) api.fensterNeuLaden().catch(() => location.reload())
  else location.reload()
}

export interface ImportFehler { fehler: string }
export interface ImportPruefung {
  quelle: string
  eintraegeQuelle: number
  serien: number
  zusammengefasst: number
  vorhanden: number
  neu: number
  staffelnNeu: number
  nichtZugeordnet: Array<{ nr: number; titel: string; typ: string; grund: string }>
  pruefen: Array<{ nr: number; titel: string; typ: string; vorschlag: { id: number; titel: string; cover: string | null } }>
  uebersprungen18: number
  uebersprungenDatei: number
  liste: Array<{
    titel: string; typ: string; vorhanden: boolean; status: string; bewertung: number | null; quellZeilen: number
    staffeln: Array<{ titel: string | null; relation: string; status: string; fortschritt: number; total: number | null; inListe: boolean }>
  }>
}
