import Dexie, { type EntityTable, type Table } from 'dexie'
import type { Comment, Exercise, JointSession, Local, Message, Outing, PeriodMark, Photo, Template, TemplateExercise, Workout, WorkoutExercise, WorkoutSet } from './types'

export type SyncTable = 'exercises' | 'templates' | 'template_exercises' | 'joint_sessions' | 'workouts' | 'workout_exercises' | 'workout_sets' | 'workout_photos' | 'external_activities' | 'comments' | 'period_marks' | 'notices'
export type Row = Local & { id: string; client_updated_at?: string } & Record<string, unknown>

/** De database op de telefoon. Eén per account, zodat accounts nooit door elkaar lopen. */
export class HatsaDb extends Dexie {
  exercises!: EntityTable<Exercise & Local, 'id'>
  templates!: EntityTable<Template & Local, 'id'>
  template_exercises!: EntityTable<TemplateExercise & Local, 'id'>
  joint_sessions!: EntityTable<JointSession & Local, 'id'>
  workouts!: EntityTable<Workout & Local, 'id'>
  workout_exercises!: EntityTable<WorkoutExercise & Local, 'id'>
  workout_sets!: EntityTable<WorkoutSet & Local, 'id'>
  workout_photos!: EntityTable<Photo & Local, 'id'>
  external_activities!: EntityTable<Outing & Local, 'id'>
  comments!: EntityTable<Comment & Local, 'id'>
  notices!: EntityTable<Message & Local, 'id'>
  period_marks!: EntityTable<PeriodMark & Local, 'id'>
  /** Foto's op opslagpad: nog te versturen én al opgehaald. */
  blobs!: Table<{ path: string; blob: Blob }, string>
  /** Verwijderingen die nog naar de server moeten. */
  tombstones!: Table<{ id: string; table: 'templates' | 'template_exercises' | 'workout_photos'; path?: string }, string>
  meta!: Table<{ key: string; value: string }, string>

  constructor(readonly userId: string) {
    super(`hatsa-${userId}`)
    this.version(1).stores({
      exercises: 'id, _dirty', templates: 'id, user_id, _dirty', template_exercises: 'id, template_id, _dirty',
      joint_sessions: 'id, _dirty', workouts: 'id, user_id, joint_id, started_at, _dirty',
      workout_exercises: 'id, workout_id, exercise_id, _dirty', workout_sets: 'id, workout_exercise_id, _dirty',
      workout_photos: 'id, workout_id, _dirty', blobs: 'path', tombstones: 'id', meta: 'key',
    })
    this.version(2).stores({ external_activities: 'id, user_id, started_at' })
    this.version(3).stores({ comments: 'id, workout_id, activity_id, _dirty' })
    this.version(4).stores({ period_marks: 'id, _dirty' })
    this.version(5).stores({ notices: 'id' })
  }

  rows(name: SyncTable) { return this.table<Row, string>(name) }

  /** Nieuwe rij, meteen gemarkeerd om te versturen. */
  async add(name: SyncTable, row: { id: string }) {
    await this.rows(name).add({ ...row, _dirty: 1, _rev: 1 } as Row)
  }

  /** Wijzigt een rij. De tijd loopt altijd vooruit, ook als de klok van de telefoon achterloopt. */
  async change(name: SyncTable, id: string, part: object) {
    await this.transaction('rw', this.rows(name), async () => {
      const old = await this.rows(name).get(id)
      if (!old) return
      const time = old.client_updated_at
        ? { client_updated_at: new Date(Math.max(Date.now(), Date.parse(old.client_updated_at) + 1)).toISOString() } : {}
      await this.rows(name).put({ ...old, ...part, ...time, _dirty: 1, _rev: old._rev + 1 } as Row)
    })
  }

  async pending() {
    const names: SyncTable[] = ['exercises', 'templates', 'template_exercises', 'joint_sessions', 'workouts', 'workout_exercises', 'workout_sets', 'workout_photos', 'comments', 'period_marks']
    const counts = await Promise.all([...names.map((n) => this.rows(n).where('_dirty').equals(1).count()), this.tombstones.count()])
    return counts.reduce((a, b) => a + b, 0)
  }
}
