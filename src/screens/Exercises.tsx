import { useLiveQuery } from 'dexie-react-hooks'
import { useNavigate, useParams } from 'react-router-dom'
import { ExerciseForm } from '../components/ExerciseForm'
import { ExercisePicker } from '../components/ExercisePicker'
import { Back, Screen } from '../components/ui'
import { editExercise, logged } from '../lib/exercises'
import { useStore } from '../lib/store'
import { isCardio } from '../lib/training'

export function Exercises() {
  const go = useNavigate()
  return <ExercisePicker title="Oefeningen" editable onClose={() => go('/trainen')} onPick={(id) => go(`/oefening/${id}`)} />
}

export function ExerciseEdit() {
  const { id = '' } = useParams(), { db } = useStore(), go = useNavigate()
  const data = useLiveQuery(async () => ({ exercise: await db.exercises.get(id), used: (await logged(db, id)).ids.size > 0 }), [db, id])
  if (!data) return null
  if (!data.exercise || isCardio(data.exercise.kind)) return <Screen title="Oefening" right={<Back />}><p className="muted">Deze oefening kun je niet aanpassen.</p></Screen>
  return (
    <Screen title="Oefening aanpassen" right={<Back />}>
      <ExerciseForm key={id} initial={data.exercise} action="Opslaan" onSave={async (v) => { await editExercise(db, id, v); go(-1) }}
        note={data.used && <p className="muted">Sets die al gelogd zijn, veranderen niet. Kies je een andere manier van loggen, dan geldt die vanaf de volgende keer.</p>} />
    </Screen>
  )
}
