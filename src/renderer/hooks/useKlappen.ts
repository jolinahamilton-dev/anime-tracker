// Handy: Suche und Filter einklappen – automatisch beim Runterscrollen, wieder auf beim Hochscrollen,
// oder per 🔍 in der Kopfleiste. Der Zustand liegt hier, weil Kopfleiste und Seite ihn teilen.
import { useEffect, useRef, useSyncExternalStore, type UIEvent } from 'react'

let stand = { da: false, zu: false } // da: die Seite hat einen einklappbaren Bereich
let sperreBis = 0
const hoerer = new Set<() => void>()

function setze(neu: Partial<typeof stand>) {
  const naechster = { ...stand, ...neu }
  if (naechster.da === stand.da && naechster.zu === stand.zu) return
  // Während der Bereich auf- oder zufährt, ändert sich die Höhe der Liste und damit die Scrollposition:
  // diese Ereignisse nicht werten, sonst flackert es
  if (naechster.zu !== stand.zu) sperreBis = Date.now() + 350
  stand = naechster
  hoerer.forEach(f => f())
}

export function useKlappStand() {
  return useSyncExternalStore(f => { hoerer.add(f); return () => { hoerer.delete(f) } }, () => stand)
}

export const klappeUm = () => setze({ zu: !stand.zu })

// Für die Seite: onScroll an die Scrollfläche hängen, zu an <Klappe> weitergeben
export function useKlappen(aktiv: boolean) {
  const { zu } = useKlappStand()
  const letzte = useRef(0)
  const weg = useRef(0) // zurückgelegter Weg in einer Richtung

  useEffect(() => {
    if (!aktiv) return
    setze({ da: true, zu: false })
    return () => setze({ da: false, zu: false })
  }, [aktiv])

  function onScroll(e: UIEvent<HTMLElement>) {
    const el = e.currentTarget
    const y = el.scrollTop
    const d = y - letzte.current
    letzte.current = y
    if (!aktiv || Date.now() < sperreBis) { weg.current = 0; return }
    if (y <= 4) { setze({ zu: false }); return }
    weg.current = Math.sign(d) === Math.sign(weg.current) ? weg.current + d : d
    const max = el.scrollHeight - el.clientHeight
    // Nur einklappen, wenn die Liste auch danach noch deutlich scrollbar ist; nicht, während dort getippt wird
    if (weg.current > 24 && y > 40 && max > 240 && !document.activeElement?.closest('.klappe')) setze({ zu: true })
    // Am unteren Ende rutscht die Position beim Größenwechsel von selbst nach oben – das ist kein Hochscrollen
    else if (weg.current < -24 && y < max - 2) setze({ zu: false })
  }

  return { zu: aktiv && zu, onScroll }
}
