import { useCallback, useEffect, useRef, useState } from 'react'
import { api, ApiError, errorMessage } from '../lib/api'
import { haptic } from '../lib/telegram'
import { track } from '../lib/analytics'
import { useStore } from '../state/store'
import type { BrainAnswerResponse, BrainResult, QuestionPublic, StartAttemptResponse } from '../types'
import { IconBolt, IconCheck, IconClock, IconRefresh, IconX } from '../components/Icons'
import { Button, Chip, ErrorBox, ProgressBar, Sheet, Spinner } from '../components/ui'

const FEEDBACK_MS = 1200
const OPTION_LETTERS = ['A', 'B', 'C', 'D']

interface Feedback {
  kind: 'correct' | 'wrong' | 'timeout'
  correctOption: number | null
  chosen: number | null
  xp: number
}

type Phase = 'loading' | 'question' | 'feedback' | 'error'

export function BrainBattle() {
  const { today, config, navigate, refreshToday, refreshProfile, toast } = useStore()
  const brain = today?.brain ?? null
  const questionSeconds = config?.brain_question_seconds ?? 15

  const [phase, setPhase] = useState<Phase>('loading')
  const [question, setQuestion] = useState<QuestionPublic | null>(null)
  const [index, setIndex] = useState(0)
  const [feedback, setFeedback] = useState<Feedback | null>(null)
  const [busy, setBusy] = useState(false)
  const [totalXp, setTotalXp] = useState(0)
  const [error, setError] = useState('')
  const [tick, setTick] = useState(0)
  const [exitOpen, setExitOpen] = useState(false)

  const attemptIdRef = useRef<number | null>(null)
  const deadlineRef = useRef(0)
  const submittingRef = useRef(false)
  const timersRef = useRef<number[]>([])
  const mountedRef = useRef(true)
  const questionRef = useRef<QuestionPublic | null>(null)
  const phaseRef = useRef<Phase>('loading')
  const bootedRef = useRef(false)

  questionRef.current = question
  phaseRef.current = phase

  const totalQuestions = brain?.total_questions ?? 5

  const later = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms)
    timersRef.current.push(id)
    return id
  }, [])

  const applyResume = useCallback(
    (res: BrainResult) => {
      attemptIdRef.current = res.attempt_id
      setTotalXp(res.xp)
      setIndex(res.answered_count)
      const nextQuestion = brain?.questions.find((q) => q.id === res.next_question_id) ?? null
      if (!nextQuestion) {
        navigate({ name: 'result', attemptId: res.attempt_id })
        return
      }
      setQuestion(nextQuestion)
      deadlineRef.current = Date.now() + Math.max(0, res.remaining_question_seconds) * 1000
      setPhase('question')
    },
    [brain, navigate],
  )

  const resync = useCallback(async () => {
    const attemptId = attemptIdRef.current
    if (attemptId == null) {
      navigate({ name: 'home' })
      return
    }
    try {
      const res = await api<BrainResult>(`/attempts/${attemptId}`)
      if (!mountedRef.current) return
      if (res.in_progress && res.next_question_id) {
        setFeedback(null)
        applyResume(res)
      } else {
        void refreshToday()
        navigate({ name: 'result', attemptId: res.attempt_id })
      }
    } catch {
      navigate({ name: 'result', attemptId })
    }
  }, [applyResume, navigate, refreshToday])

  const submitRef = useRef<(option: number | null) => void>(() => {})

  const submit = useCallback(
    async (option: number | null) => {
      const q = questionRef.current
      const attemptId = attemptIdRef.current
      if (submittingRef.current || !q || attemptId == null) return
      submittingRef.current = true
      setBusy(true)
      try {
        const res = await api<BrainAnswerResponse>(`/attempts/${attemptId}/answers`, {
          method: 'POST',
          body: { question_id: q.id, option },
        })
        submittingRef.current = false
        if (!mountedRef.current) return
        setBusy(false)
        const kind: Feedback['kind'] = res.timed_out ? 'timeout' : res.correct ? 'correct' : 'wrong'
        setFeedback({
          kind,
          correctOption: res.correct_option,
          chosen: res.chosen_option,
          xp: res.xp,
        })
        setTotalXp(res.total_xp)
        setIndex(res.answered_count)
        deadlineRef.current = Date.now() + res.question_seconds * 1000
        setPhase('feedback')
        haptic(res.correct ? 'success' : 'error')
        later(() => {
          if (!mountedRef.current) return
          if (res.finished) {
            void refreshToday()
            void refreshProfile()
            track('battle_finished', { type: 'brain', xp: res.total_xp, correct: res.correct })
            navigate({ name: 'result', attemptId })
          } else if (res.next_question) {
            setQuestion(res.next_question)
            setFeedback(null)
            setPhase('question')
          } else {
            void resync()
          }
        }, FEEDBACK_MS)
      } catch (err) {
        submittingRef.current = false
        if (!mountedRef.current) return
        setBusy(false)
        if (
          err instanceof ApiError &&
          ['already_answered', 'wrong_sequence', 'attempt_finished', 'attempt_expired'].includes(err.code)
        ) {
          await resync()
          return
        }
        toast(errorMessage(err), 'error')
        if (phaseRef.current === 'question' || phaseRef.current === 'feedback') {
          deadlineRef.current = Date.now() + 3000
          setPhase('question')
          setFeedback(null)
        }
      }
    },
    [later, navigate, refreshProfile, refreshToday, resync, toast],
  )
  submitRef.current = submit

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  useEffect(() => {
    if (bootedRef.current) return
    bootedRef.current = true

    async function boot() {
      if (!brain || !brain.questions.length) {
        setError('Bugungi Brain Battle topilmadi. Ertaga qaytib keling.')
        setPhase('error')
        return
      }
      try {
        if (brain.attempt) {
          const res = await api<BrainResult>(`/attempts/${brain.attempt.id}`)
          if (!mountedRef.current) return
          if (res.in_progress && res.next_question_id) {
            applyResume(res)
          } else {
            navigate({ name: 'result', attemptId: res.attempt_id })
          }
          return
        }
        const started = await api<StartAttemptResponse>('/attempts', {
          method: 'POST',
          body: { challenge_id: brain.challenge_id },
        })
        if (!mountedRef.current) return
        attemptIdRef.current = started.attempt_id
        setQuestion(started.question)
        setIndex(0)
        setTotalXp(0)
        deadlineRef.current = Date.now() + (started.question_seconds ?? questionSeconds) * 1000
        setPhase('question')
        track('battle_started', { type: 'brain' })
      } catch (err) {
        if (!mountedRef.current) return
        if (err instanceof ApiError && err.code === 'already_attempted' && err.attemptId) {
          attemptIdRef.current = err.attemptId
          await resync()
          return
        }
        setError(errorMessage(err))
        setPhase('error')
      }
    }

    void boot()

    return () => {
      timersRef.current.forEach((id) => window.clearTimeout(id))
      timersRef.current = []
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const id = window.setInterval(() => setTick((t) => t + 1), 200)
    return () => window.clearInterval(id)
  }, [])

  useEffect(() => {
    if (phase !== 'question') return
    if (Date.now() >= deadlineRef.current) {
      submitRef.current(null)
    }
  }, [tick, phase])

  const remainingMs = Math.max(0, deadlineRef.current - Date.now())
  const remainingSeconds = Math.ceil(remainingMs / 1000)
  const timerTone = remainingSeconds <= 5 ? 'text-rose' : remainingSeconds <= 10 ? 'text-amber' : 'text-lime'

  if (phase === 'error') {
    return (
      <div className="flex min-h-full flex-col px-5 pt-5 pb-6">
        <div className="flex items-center justify-between">
          <span className="kicker text-violet-soft">Brain Battle</span>
          <button
            type="button"
            onClick={() => navigate({ name: 'home' })}
            className="flex h-10 w-10 items-center justify-center rounded-2xl border border-white/10 bg-ink-800/70 text-mute"
            aria-label="Chiqish"
          >
            <IconX className="h-5 w-5" />
          </button>
        </div>
        <div className="mt-6 flex flex-col items-center gap-4 text-center">
          <span className="flex h-16 w-16 items-center justify-center rounded-3xl bg-violet/15 text-violet-soft">
            <IconBolt className="h-8 w-8" />
          </span>
          <ErrorBox message={error} />
          <div className="flex gap-2">
            <Button variant="soft" onClick={() => navigate({ name: 'home' })}>
              Bosh sahifa
            </Button>
            <Button
              onClick={() => {
                void refreshToday()
                navigate({ name: 'home' })
              }}
            >
              <IconRefresh className="h-4 w-4" />
              Yangilash
            </Button>
          </div>
        </div>
      </div>
    )
  }

  if (phase === 'loading' || !question) {
    return (
      <div className="flex min-h-full flex-col px-5 pt-5 pb-6">
        <div className="flex items-center justify-between">
          <span className="kicker text-violet-soft">Brain Battle</span>
          <button
            type="button"
            onClick={() => setExitOpen(true)}
            className="flex h-10 w-10 items-center justify-center rounded-2xl border border-white/10 bg-ink-800/70 text-mute"
            aria-label="Chiqish"
          >
            <IconX className="h-5 w-5" />
          </button>
        </div>
        <div className="flex flex-1 flex-col items-center justify-center gap-4">
          <Spinner className="h-7 w-7" />
          <p className="text-sm text-mute">Savollar tayyorlanmoqda…</p>
        </div>
        <Sheet open={exitOpen} onClose={() => setExitOpen(false)} title="Chiqish">
          <p className="mb-4 text-sm text-mute">
            Urinish saqlanadi — qaytganingizda qolgan savoldan davom etasiz, lekin taymer to&apos;xtamaydi.
          </p>
          <div className="flex gap-2">
            <Button variant="soft" full onClick={() => setExitOpen(false)}>
              Davom etish
            </Button>
            <Button variant="danger" full onClick={() => navigate({ name: 'home' })}>
              Chiqish
            </Button>
          </div>
        </Sheet>
      </div>
    )
  }

  const showFeedback = phase === 'feedback' && feedback !== null
  const correctIndex = feedback?.correctOption ?? null

  function optionClass(i: number): string {
    if (!showFeedback) {
      return 'border-white/10 bg-ink-800/80 hover:border-violet/50 hover:bg-violet/10 active:scale-[0.99]'
    }
    if (i === correctIndex) return 'border-mint/70 bg-mint/15 text-cream'
    if (i === feedback?.chosen && feedback.kind === 'wrong') return 'border-rose/70 bg-rose/15 text-cream'
    return 'border-white/6 bg-ink-800/40 opacity-50'
  }

  return (
    <div className="flex min-h-full flex-col px-4 pt-4 pb-6 md:px-5">
      <div className="mb-4 flex items-center gap-3">
        <button
          type="button"
          onClick={() => setExitOpen(true)}
          className="flex h-10 w-10 items-center justify-center rounded-2xl border border-white/10 bg-ink-800/70 text-mute transition hover:text-cream"
          aria-label="Chiqish"
        >
          <IconX className="h-5 w-5" />
        </button>
        <div className="flex flex-1 gap-1.5">
          {Array.from({ length: totalQuestions }).map((_, i) => {
            const done = i < index
            const current = i === index && phase === 'question'
            return (
              <span
                key={i}
                className={`h-1.5 flex-1 rounded-full transition ${
                  current ? 'bg-violet' : done ? 'bg-violet/70' : 'bg-white/10'
                }`}
              />
            )
          })}
        </div>
        <div
          className={`flex items-center gap-1 font-display text-lg tabular-nums ${timerTone}`}
          aria-live="polite"
        >
          <IconClock className="h-4 w-4" />
          {phase === 'question' ? remainingSeconds : '—'}
        </div>
      </div>

      <div className="mb-3 flex items-center justify-between">
        <Chip tone="violet">
          Brain Battle · {Math.min(index + 1, totalQuestions)}/{totalQuestions}
        </Chip>
        <span className="text-xs text-mute">
          Jami: <span className="font-semibold text-lime">{totalXp} XP</span>
        </span>
      </div>

      {brain?.theme ? (
        <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-violet-soft/80">
          {brain.theme}
        </p>
      ) : null}
      <h2 className="mb-4 font-display text-xl leading-snug text-cream">{question.text}</h2>

      <div className="flex flex-col gap-2.5">
        {question.options.map((opt, i) => (
          <button
            key={`${question.id}-${i}`}
            type="button"
            disabled={busy || showFeedback}
            onClick={() => submit(i)}
            className={`flex items-center gap-3 rounded-2xl border px-4 py-3.5 text-left transition disabled:cursor-default ${optionClass(i)}`}
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-ink-950/50 font-display text-sm text-cream/80">
              {showFeedback && i === correctIndex ? (
                <IconCheck className="h-4 w-4 text-mint" />
              ) : showFeedback && i === feedback?.chosen && feedback.kind === 'wrong' ? (
                <IconX className="h-4 w-4 text-rose" />
              ) : (
                (OPTION_LETTERS[i] ?? i + 1)
              )}
            </span>
            <span className="flex-1 text-[15px] leading-snug text-cream">{opt}</span>
          </button>
        ))}
      </div>

      <div className="mt-5 min-h-[64px]">
        {busy ? (
          <div className="flex items-center justify-center gap-2 text-sm text-mute">
            <Spinner className="h-4 w-4" /> Tekshirilmoqda…
          </div>
        ) : null}
        {showFeedback && feedback ? (
          <div
            className={`animate-pop rounded-2xl border px-4 py-3 text-center ${
              feedback.kind === 'correct'
                ? 'border-mint/40 bg-mint/10'
                : feedback.kind === 'timeout'
                  ? 'border-amber/40 bg-amber/10'
                  : 'border-rose/40 bg-rose/10'
            }`}
          >
            <p
              className={`font-display text-base ${
                feedback.kind === 'correct'
                  ? 'text-mint'
                  : feedback.kind === 'timeout'
                    ? 'text-amber'
                    : 'text-rose'
              }`}
            >
              {feedback.kind === 'correct'
                ? feedback.xp >= 140
                  ? `Chaqmoq tezlik! +${feedback.xp} XP`
                  : `To‘g‘ri! +${feedback.xp} XP`
                : feedback.kind === 'timeout'
                  ? 'Vaqt tugadi! 0 XP'
                  : 'Xato · 0 XP'}
            </p>
            {feedback.kind !== 'correct' && feedback.correctOption != null ? (
              <p className="mt-1 text-xs text-mute">
                To&apos;g&apos;ri javob: {question.options[feedback.correctOption]}
              </p>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="mt-auto pt-3">
        <ProgressBar value={index / Math.max(1, totalQuestions)} tone="violet" />
      </div>

      <Sheet open={exitOpen} onClose={() => setExitOpen(false)} title="O‘yindan chiqish?">
        <p className="mb-4 text-sm leading-relaxed text-mute">
          Vaqt to&apos;xtamaydi: urinish saqlanadi va qaytganingizda qolgan savoldan davom etasiz. Javob
          bermagan savollar vaqt tugashi bilan hisoblanadi.
        </p>
        <div className="flex gap-2">
          <Button variant="soft" full onClick={() => setExitOpen(false)}>
            Davom etish
          </Button>
          <Button
            variant="danger"
            full
            onClick={() => {
              setExitOpen(false)
              void refreshToday()
              navigate({ name: 'home' })
            }}
          >
            Chiqish
          </Button>
        </div>
      </Sheet>
    </div>
  )
}
