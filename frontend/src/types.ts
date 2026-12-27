export interface AppConfig {
  bot_username: string | null
  dev_auth: boolean
  brain_question_seconds: number
  brain_questions_per_day: number
  social_min_participants: number
  crew_max_members: number
  avatars: string[]
  timezone: string
}

export interface CrewSummary {
  id: number
  name: string
  invite_code: string
  rank: number | null
  weekly_xp: number
  days_participated: number
  today_xp: number
  member_count: number
}

export interface Profile {
  id: number
  telegram_id: number
  name: string
  avatar: string
  username: string | null
  onboarded: boolean
  is_admin: boolean
  total_xp: number
  level: number
  level_xp: number
  level_span: number
  next_level_xp: number
  created_at: string
  crew: CrewSummary | null
}

export interface AuthResponse {
  token: string
  is_new: boolean
  user: Profile
}

export type MemberRole = 'owner' | 'member'

export interface CrewMember {
  user_id: number
  name: string
  avatar: string
  role: MemberRole
  joined_at: string
  today_xp: number
  week_xp: number
  counted_today: boolean
}

export interface Crew {
  id: number
  name: string
  owner_id: number | null
  invite_code: string
  invite_link: string | null
  member_count: number
  max_members: number
  created_at: string
  weekly: {
    rank: number | null
    xp: number
    days_participated: number
    week_start: string
    week_end: string
  }
  today_xp: number
  daily_top_n: number
  members: CrewMember[]
}

export interface QuestionPublic {
  id: number
  position: number
  text: string
  options: string[]
}

export type BrainAttemptStatus = 'in_progress' | 'finished' | 'expired'

export interface BrainAttemptSummary {
  id: number
  status: BrainAttemptStatus
  xp: number
  answered_count: number
  correct_count: number
  total_questions: number
  remaining_seconds: number
  expires_at: string
}

export interface SocialAttemptSummary {
  id: number
  answered: boolean
  option: number | null
  xp: number
  revealed: boolean
  participants: number
  needed: number
}

export interface BrainChallengeToday {
  challenge_id: number
  theme: string | null
  total_questions: number
  questions: QuestionPublic[]
  attempt: BrainAttemptSummary | null
}

export interface SocialChallengeToday {
  challenge_id: number
  theme: string | null
  question: QuestionPublic | null
  attempt: SocialAttemptSummary | null
}

export interface TodayData {
  date: string
  server_time: string
  brain: BrainChallengeToday | null
  social: SocialChallengeToday | null
}

export interface StartAttemptResponse {
  attempt_id: number
  challenge_id: number
  type: 'brain' | 'social'
  started_at?: string
  expires_at?: string
  question_seconds?: number
  total_questions: number
  question: QuestionPublic
}

export interface BrainAnswerResponse {
  accepted: boolean
  correct: boolean
  is_correct: boolean
  timed_out: boolean
  correct_option: number | null
  chosen_option: number | null
  xp: number
  bonus_seconds: number
  elapsed_ms: number
  question_id: number
  question_seconds: number
  answered_count: number
  total_questions: number
  next_question: QuestionPublic | null
  finished: boolean
  total_xp: number
  expires_at: string
}

export interface SocialAnswerResponse {
  accepted: boolean
  hidden: boolean
  finished: boolean
  total_xp: number
  participants: number
  needed: number
  crew_id: number | null
}

export interface CrewResult {
  id: number
  name: string
  rank: number | null
  prev_rank: number | null
  rank_delta: number
  weekly_xp: number
  days_participated: number
  today_xp: number
  is_current_crew: boolean
}

export interface ResultAnswer {
  question_id: number
  position: number
  text: string
  options: string[]
  correct_option: number | null
  answered: boolean
  chosen_option: number | null
  is_correct: boolean
  timed_out: boolean
  xp: number
  elapsed_ms: number | null
}

export interface BrainResult {
  attempt_id: number
  challenge_id: number
  date: string
  xp: number
  crew: CrewResult | null
  type: 'brain'
  total_questions: number
  correct_count: number
  answered_count: number
  finished: boolean
  expired: boolean
  in_progress: boolean
  flagged: boolean
  finished_at: string | null
  expires_at: string
  question_seconds: number
  next_question_id: number | null
  remaining_question_seconds: number
  remaining_seconds: number
  answers: ResultAnswer[]
}

export interface SocialResult {
  attempt_id: number
  challenge_id: number
  date: string
  xp: number
  crew: CrewResult | null
  type: 'social'
  question: QuestionPublic | null
  answered: boolean
  answer_option: number | null
  revealed: boolean
  majority_option: number | null
  tie: boolean
  participants: number
  needed: number
  option_counts: { option: number; count: number }[]
  finished: boolean
}

export type AttemptResult = BrainResult | SocialResult

export interface LeaderboardRow {
  rank: number
  crew_id: number
  name: string
  weekly_xp: number
  days_participated: number
  member_count: number
  is_mine: boolean
}

export interface LeaderboardData {
  week: { key: string; start: string; end: string; is_current: boolean; is_past: boolean }
  crews: LeaderboardRow[]
  my_crew: LeaderboardRow | null
}

export interface HistoryItem {
  attempt_id: number
  challenge_id: number
  type: 'brain' | 'social'
  date: string
  xp: number
  correct_count: number
  total_questions: number
  answered_count: number
  finished: boolean
  pending: boolean
}

export interface AdminSummary {
  date: string
  users: number
  active_crews: number
  attempts_today: number
  open_reports: number
  flagged_attempts: number
}

export interface AdminReport {
  id: number
  target_type: 'crew' | 'user'
  target_id: number
  target: null | { type: string; id: number; name: string; is_active?: boolean; telegram_id?: number }
  reason: string
  status: 'open' | 'resolved' | 'dismissed'
  created_at: string
  resolved_at: string | null
  reporter: { id: number; name: string; telegram_id: number }
}

export interface FlaggedAttempt {
  attempt_id: number
  user: { id: number; name: string; telegram_id: number }
  challenge_id: number
  type: string
  date: string
  xp: number
  reason: string | null
  started_at: string
  finished_at: string | null
}

export type Route =
  | { name: 'home' }
  | { name: 'crew' }
  | { name: 'leaderboard' }
  | { name: 'profile' }
  | { name: 'admin' }
  | { name: 'brain' }
  | { name: 'social' }
  | { name: 'result'; attemptId: number }
