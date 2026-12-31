export type Kind = 'weight_reps' | 'bodyweight_reps' | 'assisted_reps' | 'duration' | 'stairmaster' | 'incline_walk'
/** Lokale boekhouding: _dirty = moet nog verstuurd, _rev telt lokale wijzigingen. */
export type Local = { _dirty: 0 | 1; _rev: number }

export type Exercise = {
  id: string; owner_id: string | null; slug?: string | null; name: string; muscle_group: string; kind: Kind; per_dumbbell: boolean; archived: boolean
}
export type Template = { id: string; user_id: string; name: string; position: number }
export type TemplateExercise = { id: string; template_id: string; exercise_id: string; position: number }
export type JointSession = { id: string; created_by: string; partner_id: string }
type Versioned = { id: string; client_updated_at: string; deleted_at: string | null; server_updated_at?: string }
export type Workout = Versioned & {
  user_id: string; joint_id: string | null; created_by: string; template_id: string | null
  title: string; notes: string; started_at: string; ended_at: string | null; import_batch?: string | null
}
export type WorkoutExercise = Versioned & { workout_id: string; exercise_id: string; position: number; skipped: boolean }
export type SetValues = {
  weight_kg: number | null; reps: number | null; duration_s: number | null
  level: number | null; floors: number | null; speed_kmh: number | null; incline_pct: number | null
}
export type WorkoutSet = Versioned & SetValues & {
  workout_exercise_id: string; position: number; logged_at: string; entered_by: string; updated_by: string
}
export type Photo = { id: string; workout_id: string; user_id: string; storage_path: string; width: number | null; height: number | null; created_at: string }
/** Activiteit buiten de gym, nu alleen uit Garmin. De server beheert deze rijen. */
export type Outing = {
  id: string; user_id: string; sport: string; started_at: string; duration_s: number | null; distance_m: number | null
  elevation_m: number | null; avg_hr: number | null; max_hr: number | null; deleted_at: string | null; server_updated_at?: string
  /** Lijn voor de kaart; null = nog niet opgehaald, leeg = geen route. */
  route?: string | null
  /** Per kilometer: meters, seconden, hartslag. null = nog niet uitgerekend, leeg = niet bekend. */
  splits?: [meters: number, seconds: number, hr: number | null][] | null
}
/** Reactie onder een training of een activiteit: precies één van de twee is ingevuld. */
export type Comment = Versioned & { user_id: string; workout_id: string | null; activity_id: string | null; body: string; written_at: string }
/** Ongesteld tijdens deze training; id is die van de training. Alleen de persoon zelf krijgt deze rijen. */
export type PeriodMark = { id: string; user_id: string; active: boolean; client_updated_at: string; server_updated_at?: string }
/** Bericht van Hatsa! zelf: herinnering, zondagmelding of persoonlijk bericht. De server schrijft, ieder krijgt alleen de eigen. */
export type Message = { id: string; user_id: string; title: string; body: string; path: string; created_at: string; server_updated_at?: string }
