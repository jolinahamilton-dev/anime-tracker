// Prüfung auf Knopfdruck (Namen und Aktualität) sowie Status beim Einpflegen. AniList ist gemockt.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const path = require('path')
const { erstelleUmgebung } = require('./hilfe')

const BUILD = process.env.ANIME_TRACKER_TEST_BUILD
const { pruefeAktualitaet } = require(path.join(BUILD, 'main/handlers/aktualitaet.js'))
const { merkeTitel } = require(path.join(BUILD, 'main/handlers/titel.js'))
const { registerEntryHandlers } = require(path.join(BUILD, 'main/handlers/entries.js'))

const kanaele = {}
registerEntryHandlers({ handle: (n, f) => { kanaele[n] = f } })

async function geraet() {
  const u = await erstelleUmgebung()
  return u.geraet('pc')
}

/** AniList-Attrappe: liefert die Medien zu id_in und merkt sich die Anfragen */
function anilist(medien) {
  const anfragen = []
  globalThis.fetch = async (_, init) => {
    const { query, variables } = JSON.parse(init.body)
    anfragen.push({ query, variables })
    const media = variables.ids.map(id => medien[id]).filter(m => m && query.includes(`type: ${m.type}`))
    return { status: 200, headers: { get: () => null }, text: async () => JSON.stringify({ data: { Page: { media } } }) }
  }
  return anfragen
}
const medium = (id, type, romaji, mehr = {}) => ({
  id, type, status: 'FINISHED', format: type === 'ANIME' ? 'TV' : 'MANGA', episodes: null, chapters: null, volumes: null,
  nextAiringEpisode: null, title: { romaji, english: null, native: null }, coverImage: { large: null }, relations: { edges: [] }, ...mehr,
})

test('Einpflegen: „Geplant“ beginnt bei 0, „Beendet“ füllt auf und zählt nicht als gesehen', async () => {
  const g = await geraet()
  g.aktiv()
  const neu = (title, status) => kanaele['entries:create']({ sender: {} },
    { type: 'ANIME', title, status, total_episodes: 12, progress_episodes: 5 })
  assert.equal(neu('Plan', 'planned').progress_episodes, 0)
  assert.equal(neu('Lauf', 'ongoing').progress_episodes, 5)
  assert.equal(neu('Fertig', 'completed').progress_episodes, 12)
  assert.deepEqual([...new Set(g.alle('SELECT quelle FROM verlauf').map(z => z.quelle))], ['auto'])
})

test('Prüfung: Namen, Zahlen und neue Staffel werden gemeldet; Eigenes bleibt', async () => {
  const g = await geraet()
  g.aendere(`INSERT INTO entries (anilist_id, type, title, status, nickname, rating, progress_chapters, total_chapters)
    VALUES (1, 'MANGA', 'Alter Name', 'ongoing', 'Spitzi', 8, 40, NULL)`)
  g.aendere(`INSERT INTO entries (anilist_id, type, title, status, progress_episodes, total_episodes)
    VALUES (2, 'ANIME', 'Meine Schreibweise', 'completed', 12, 12)`)
  const animeId = g.eins('SELECT id FROM entries WHERE anilist_id = 2').id
  g.aendere(`INSERT INTO watch_order (entry_id, related_anilist_id, relation_type, position, title, total_episodes, progress_episodes, item_status, media_status, aired_episodes)
    VALUES (?, 2, 'MAIN', 0, 'Serie', 12, 12, 'completed', 'FINISHED', 12)`, [animeId])
  g.aktiv()
  merkeTitel(1, { romaji: 'Alter Name' })
  merkeTitel(2, { romaji: 'Serie' })

  const s2 = medium(3, 'ANIME', 'Serie 2', { status: 'RELEASING', episodes: 10, nextAiringEpisode: { episode: 3 } })
  const anfragen = anilist({
    1: medium(1, 'MANGA', 'Neuer Name', { chapters: 90, volumes: 10 }),
    2: medium(2, 'ANIME', 'Serie', { episodes: 12, title: { romaji: 'Serie', english: 'The Show', native: null },
      relations: { edges: [{ relationType: 'SEQUEL', node: s2 }] } }),
    3: s2,
  })
  g.aktiv()
  const r = await pruefeAktualitaet(null, { wartezeit: 0 })

  const manga = g.eins('SELECT * FROM entries WHERE anilist_id = 1')
  assert.equal(manga.title, 'Neuer Name')
  assert.deepEqual([manga.nickname, manga.rating, manga.progress_chapters, manga.total_chapters, manga.total_volumes], ['Spitzi', 8, 40, 90, 10])
  const anime = g.eins('SELECT * FROM entries WHERE anilist_id = 2')
  // Eigene Schreibweise bleibt, nicht abonniert → Status bleibt
  assert.deepEqual([anime.title, anime.status, anime.progress_episodes], ['Meine Schreibweise', 'completed', 12])
  assert.equal(g.alle('SELECT * FROM watch_order WHERE entry_id = ?', [animeId]).length, 2)

  assert.equal(r.geprueft, 2)
  const text = r.aenderungen.flatMap(a => a.punkte).join('\n')
  assert.match(text, /Name: „Alter Name“ → „Neuer Name“/)
  assert.match(text, /Name: „Meine Schreibweise“ → „The Show“/)
  assert.match(text, /Kapitel: \? → 90/)
  assert.match(text, /Neu in der Reihe: Serie 2 \(läuft jetzt\)/)
  for (const a of anfragen) {
    assert.ok(a.variables.ids.length <= 25)
    assert.ok(!('adult' in a.variables) && !a.query.includes('isAdult'))
  }
})

test('Prüfung: kleinere AniList-Zahl als der eigene Stand wird nicht übernommen; ohne Watch-Order keine neue', async () => {
  const g = await geraet()
  g.aendere(`INSERT INTO entries (anilist_id, type, title, status, progress_chapters, total_chapters) VALUES (1, 'MANGA', 'M', 'ongoing', 50, 60)`)
  g.aendere(`INSERT INTO entries (anilist_id, type, title, status, progress_episodes, total_episodes) VALUES (2, 'ANIME', 'A', 'planned', 0, NULL)`)
  anilist({ 1: medium(1, 'MANGA', 'M', { chapters: 30 }), 2: medium(2, 'ANIME', 'A', { episodes: 24 }) })
  g.aktiv()
  const r = await pruefeAktualitaet(null, { wartezeit: 0 })
  assert.equal(g.eins('SELECT total_chapters AS v FROM entries WHERE anilist_id = 1').v, 60)
  assert.equal(g.eins('SELECT total_episodes AS v FROM entries WHERE anilist_id = 2').v, 24)
  assert.equal(g.alle('SELECT * FROM watch_order').length, 0)
  assert.deepEqual(r.aenderungen.map(a => a.punkte), [['Folgen: ? → 24']])
})
