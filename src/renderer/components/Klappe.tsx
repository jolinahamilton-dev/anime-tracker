import type { ReactNode } from 'react'

// Einklappbarer Bereich (nur am Handy wirksam, am PC „display: contents“ – siehe handy.css)
export default function Klappe({ zu, children }: { zu: boolean; children: ReactNode }) {
  return (
    <div className={zu ? 'klappe klappe--zu' : 'klappe'}>
      <div className="klappe-inhalt">{children}</div>
    </div>
  )
}
