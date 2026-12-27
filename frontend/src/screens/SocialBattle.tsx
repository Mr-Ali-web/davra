import { useEffect, useRef, useState } from 'react'
import { api, ApiError, errorMessage } from '../lib/api'
import { haptic } from '../lib/telegram'
import { track } from '../lib/analytics'
import { useStore } from '../state/store'
import type {
  QuestionPublic,
  SocialAnswerResponse,
  SocialResult,
  StartAttemptResponse,
} from '../types'
import { IconCheck, IconLock, IconUsers, IconX } from '../components/Icons'
import { Button, Chip, ErrorBox, ProgressBar, Spinner } from '../components/ui'

const OPTION_LETTERS = ['A', 'B', 'C', 'D']

export function SocialBattle() {
  const { today, config, navigate, refreshToday, refreshCrew, refreshProfile, toast } = useStore()
  const social = today?.social ?? null
  const neededDefault = config?.social_min_participants ?? 3

  const [question, setQuestion] = useState<QuestionPublic | null>(social?.question ?? null)
  const [attemptId, setAttemptId] = useState<number | null>(social?.attempt?.id ?? null)
  const [chosen, setChosen] = useState<number | null>(null)
  const [submitted, setSubmitted] = useState(false)
  const [participants, setParticipants] = useState(social?.attempt?.participants ?? 0)
  const [needed, setNeeded] = useState(social?.attempt?.needed ?? neededDefault)
  const [booting, setBooting] = useState(true)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const bootedRef = useRef(false)
  const mountedRef = useRef(true)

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
      if (!social || !social.question) {
        setError('Bugungi Social Battle topilmadi. Ertaga qaytib keling.')
        setBooting(false)
        return
      }
      if (social.attempt) {
        if (social.attempt.answered) {
          navigate({ name: 'result', attemptId: social.attempt.id })
          return
        }
        setAttemptId(social.attempt.id)
        setQuestion(social.question)
        setParticipants(social.attempt.participants)
        setNeeded(social.attempt.needed)
        setBooting(false)
        return
      }
      try {
        const started = await api<StartAttemptResponse>('/attempts', {
          method: 'POST',
          body: { challenge_id: social.challenge_id },
        })
        if (!mountedRef.current) return
        setAttemptId(started.attempt_id)
        setQuestion(started.question)
        track('battle_started', { type: 'social' })
      } catch (err) {
        if (!mountedRef.current) return
        if (err instanceof ApiError && err.code === 'already_attempted' && err.attemptId) {
          try {
            const res = await api<SocialResult>(`/attempts/${err.attemptId}`)
            if (!mountedRef.current) return
            if (res.answered) {
              navigate({ name: 'result', attemptId: res.attempt_id })
              return
            }
            setAttemptId(res.attempt_id)
            setQuestion(res.question)
            setParticipants(res.participants)
            setNeeded(res.needed)
            return
          } catch (inner) {
            if (mountedRef.current) setError(errorMessage(inner))
            return
          }
        }
        if (err instanceof ApiError && err.code === 'crew_required') {
          toast('Social Battle uchun avval crew kerak.', 'error')
          navigate({ name: 'crew' })
          return
        }
        setError(errorMessage(err))
      } finally {
        if (mountedRef.current) setBooting(false)
      }
    }

    void boot()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function submitAnswer() {
    if (chosen == null || !question || attemptId == null || sending) return
    setSending(true)
    try {
      const res = await api<SocialAnswerResponse>(`/attempts/${attemptId}/answers`, {
        method: 'POST',
        body: { question_id: question.id, option: chosen },
      })
      haptic('success')
      setParticipants(res.participants)
      setNeeded(res.needed)
      setSubmitted(true)
      track('battle_finished', { type: 'social', hidden: true })
      void refreshToday()
      void refreshCrew()
      void refreshProfile()
    } catch (err) {
      if (err instanceof ApiError && err.code === 'already_answered') {
        navigate({ name: 'result', attemptId })
        return
      }
      if (err instanceof ApiError && err.code === 'crew_required') {
        toast('Social Battle uchun avval crew kerak.', 'error')
        navigate({ name: 'crew' })
        return
      }
      toast(errorMessage(err), 'error')
    } finally {
      setSending(false)
    }
  }

  if (booting) {
    return (
      <div className="flex min-h-full flex-col items-center justify-center gap-4 px-5">
        <Spinner className="h-7 w-7" />
        <p className="text-sm text-mute">Savol tayyorlanmoqda…</p>
      </div>
    )
  }

  if (error || !question) {
    return (
      <div className="flex min-h-full flex-col px-5 pt-4 pb-6">
        <div className="mb-6 flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate({ name: 'home' })}
            className="flex h-10 w-10 items-center justify-center rounded-2xl border border-white/10 bg-ink-800/70 text-mute"
            aria-label="Orqaga"
          >
            <IconX className="h-5 w-5" />
          </button>
          <span className="kicker text-coral">Social Battle</span>
        </div>
        <div className="flex flex-col items-center gap-4 text-center">
          <span className="flex h-16 w-16 items-center justify-center rounded-3xl bg-coral/15 text-coral">
            <IconUsers className="h-8 w-8" />
          </span>
          <ErrorBox message={error || 'Savol topilmadi.'} />
          <Button variant="soft" onClick={() => navigate({ name: 'home' })}>
            Bosh sahifa
          </Button>
        </div>
      </div>
    )
  }

  if (submitted) {
    return (
      <div className="flex min-h-full flex-col px-5 pt-5 pb-6">
        <div className="mb-4 flex items-center gap-3">
          <span className="kicker text-coral">Social Battle</span>
        </div>
        <div className="flex flex-1 flex-col items-center justify-center text-center">
          <span className="animate-pop flex h-20 w-20 items-center justify-center rounded-[28px] border border-coral/30 bg-coral/15 text-coral">
            <IconLock className="h-9 w-9" />
          </span>
          <h2 className="mt-5 font-display text-2xl leading-snug text-cream">
            Javobingiz yashirin!
          </h2>
          <p className="mt-2 max-w-[320px] text-sm leading-relaxed text-mute">
            Javoblar bugun <span className="font-semibold text-cream">00:00</span> (Toshkent vaqti) da
            ochiladi. Crew ko&apos;pchiligi nimani tanlaganini o&apos;shanda bilib olasiz.
          </p>

          <div className="mt-6 w-full max-w-[300px] rounded-2xl border border-white/8 bg-ink-850/70 p-4">
            <div className="flex items-baseline justify-between">
              <span className="text-xs text-mute">Sizning tanovingiz</span>
              <Chip tone="coral">{OPTION_LETTERS[chosen ?? 0]}</Chip>
            </div>
            <p className="mt-2 text-left text-[15px] font-medium leading-snug text-cream">
              {chosen != null ? question.options[chosen] : ''}
            </p>
          </div>

          <div className="mt-5 w-full max-w-[300px]">
            <div className="mb-1.5 flex justify-between text-xs text-mute">
              <span>Ishtirokchilar</span>
              <span>
                <span className="font-semibold text-cream">{participants}</span> /{' '}
                {Math.max(needed, participants)}
              </span>
            </div>
            <ProgressBar value={participants / Math.max(needed, participants, 1)} tone="coral" />
            <p className="mt-2 text-[11px] leading-snug text-mute">
              {participants >= needed
                ? 'Yetarli ishtirokchi bor — natija 00:00 da hisoblanadi.'
                : `Natija hisoblanishi uchun kamida ${needed} ishtirokchi kerak.`}
            </p>
          </div>
        </div>

        <div className="mt-6 flex flex-col gap-2">
          <Button
            variant="coral"
            full
            onClick={() => attemptId != null && navigate({ name: 'result', attemptId })}
          >
            Natijani ko&apos;rish
          </Button>
          <Button variant="soft" full onClick={() => navigate({ name: 'home' })}>
            Bosh sahifa
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="flex min-h-full flex-col px-4 pt-4 pb-6 md:px-5">
      <div className="mb-4 flex items-center gap-3">
        <button
          type="button"
          onClick={() => navigate({ name: 'home' })}
          className="flex h-10 w-10 items-center justify-center rounded-2xl border border-white/10 bg-ink-800/70 text-mute transition hover:text-cream"
          aria-label="Orqaga"
        >
          <IconX className="h-5 w-5" />
        </button>
        <span className="kicker text-coral">Social Battle</span>
        <span className="ml-auto">
          <Chip tone="coral">Javob 00:00 da ochiladi</Chip>
        </span>
      </div>

      {social?.theme ? (
        <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-coral/80">
          {social.theme}
        </p>
      ) : null}
      <h2 className="mb-1.5 font-display text-xl leading-snug text-cream">{question.text}</h2>
      <p className="mb-4 text-[13px] leading-snug text-mute">
        Crew&apos;ingizning ko&apos;pchiligi qaysi variantni tanlaydi? Faqat bitta javob berish mumkin.
      </p>

      <div className="flex flex-col gap-2.5">
        {question.options.map((opt, i) => {
          const active = chosen === i
          return (
            <button
              key={`${question.id}-${i}`}
              type="button"
              disabled={sending}
              onClick={() => {
                setChosen(i)
                haptic('light')
              }}
              className={`flex items-center gap-3 rounded-2xl border px-4 py-3.5 text-left transition ${
                active
                  ? 'border-coral bg-coral/15'
                  : 'border-white/10 bg-ink-800/80 hover:border-coral/40 hover:bg-coral/8'
              }`}
              aria-pressed={active}
            >
              <span
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl font-display text-sm ${
                  active ? 'bg-coral text-ink-950' : 'bg-ink-950/50 text-cream/80'
                }`}
              >
                {active ? <IconCheck className="h-4 w-4" /> : (OPTION_LETTERS[i] ?? i + 1)}
              </span>
              <span className="flex-1 text-[15px] leading-snug text-cream">{opt}</span>
            </button>
          )
        })}
      </div>

      <div className="mt-auto pt-5">
        <Button
          variant="coral"
          size="lg"
          full
          disabled={chosen == null}
          loading={sending}
          onClick={submitAnswer}
        >
          Javobni yuborish
        </Button>
        <p className="mt-2.5 text-center text-[11px] text-mute">
          Yuborgandan keyin o&apos;zgartirib bo&apos;lmaydi.
        </p>
      </div>
    </div>
  )
}
