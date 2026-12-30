import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { LineChart } from '../components/LineChart'
import { Screen } from '../components/ui'
import { nl, progress } from '../lib/progress'
import { dayLabel, history, legday, sessions, today, trained } from './data'

export function Feed() {
  const go = useNavigate()
  const [photo, setPhoto] = useState(true)
  const monday = new Date(today); monday.setDate(today.getDate() - ((today.getDay() + 6) % 7))
  const week = ['ma', 'di', 'wo', 'do', 'vr', 'za', 'zo'].map((name, i) => {
    const d = new Date(monday); d.setDate(monday.getDate() + i)
    return { name, done: trained('Joost', d), now: +d === +today }
  })
  const points = history('Joost', legday[0]).slice(-12)
  return (
    <Screen title="Hatsa!" right={<span className="streak">9 weken op rij</span>}>
      <section className="card">
        <ol className="week" aria-label="Deze week">
          {week.map((d) => (
            <li key={d.name} className={`${d.done ? 'done' : ''} ${d.now ? 'now' : ''}`} aria-label={`${d.name}${d.done ? ', getraind' : ''}`}><i />{d.name}</li>
          ))}
        </ol>
        <button className="primary" onClick={() => go('/trainen')}>Training starten</button>
      </section>
      <figure className="card opening" hidden={!photo}>
        <img src="/Hatsa/prive/opening.jpg" alt="" onError={() => setPhoto(false)} />
        <figcaption>Eerst water. Dan Hatsa!</figcaption>
      </figure>
      <section className="card">
        <div><h2>Squat</h2><p className="muted">{progress(points).text} dan drie maanden geleden</p></div>
        <LineChart name="Squat" unit="kg" data={points.map((p) => ({ date: p.date, value: p.weight, label: `${nl(p.weight)} kg x ${p.reps}` }))} />
      </section>
      <section className="card list">
        {sessions.map((s, i) => (
          <details key={i}>
            <summary>
              <b className="initial">{s.who[0]}</b>
              <span className="grow">{s.title}<small>{s.who}, {s.minutes} min</small></span>
              <small>{dayLabel(s.days)}</small>
            </summary>
            <p className="muted">{s.detail}</p>
          </details>
        ))}
      </section>
    </Screen>
  )
}
