import { useCallback, useEffect, useState } from 'react'
import { api, errorMessage } from '../lib/api'
import { copyText, haptic, shareUrl } from '../lib/telegram'
import { track } from '../lib/analytics'
import { formatNum, timeUntilTashkentMidnight } from '../lib/format'
import { useStore } from '../state/store'
import type { AttemptResult, BrainResult, CrewResult, SocialResult } from '../types'
import {
  IconBolt,
  IconCheck,
  IconClock,
  IconCrown,
  IconLock,
  IconShare,
  IconUsers,
  IconX,
} from '../components/Icons'
import { Avatar, Button, Card, Chip, ErrorBox, ProgressBar, Spinner } from '../components/ui'

const OPTION_LETTERS = ['A', 'B', 'C', 'D']

function crewSummaryText(crew: CrewResult, isCurrent: boolean): string {
  if (!isCurrent) return "Bu natija oldingi crew'ingiz hisobida qoldi."
  if (crew.today_xp === 0) return "Bugun crew hisobiga hali XP qo'shilmadi."
  return `Bugun crew hisobiga ${formatNum(crew.today_xp)} XP qo'shildi.`
}

function CrewCard({ crew }: { crew: CrewResult }) {
  const delta = crew.rank_delta
  return (
    <Card className="mt-4 border-white/10 p-4">
      <div className="flex items-center gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-violet/20 text-violet-soft">
          <IconCrown className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-display text-[15px] text-cream">{crew.name}</p>
          <p className="text-xs text-mute">
            Haftalik: <span className="font-semibold text-lime">{formatNum(crew.weekly_xp)} XP</span> ·{' '}
            {crew.days_participated} kun
          </p>
        </div>
        <div className="text-right">
          <p className="font-display text-xl text-cream">
            #{crew.rank ?? '—'}
            {delta > 0 ? <span className="ml-1 text-xs text-mint">▲{delta}</span> : null}
            {delta < 0 ? <span className="ml-1 text-xs text-rose">▼{Math.abs(delta)}</span> : null}
          </p>
          <p className="text-[10px] text-mute">haftalik o&apos;rin</p>
        </div>
      </div>
      <p className="mt-3 rounded-xl bg-ink-950/40 px-3 py-2 text-[11.5px] leading-snug text-mute">
        {crewSummaryText(crew, crew.is_current_crew)}
      </p>
    </Card>
  )
}

function answerState(a: BrainResult['answers'][number]): {
  label: string
  tone: string
  Icon: typeof IconCheck
} {
  if (!a.answered) return { label: 'Javob berilmadi', tone: 'text-mute bg-white/8', Icon: IconClock }
  if (a.timed_out) return { label: 'Vaqt tugadi', tone: 'text-amber bg-amber/15', Icon: IconClock }
  if (a.is_correct) return { label: `+${a.xp} XP`, tone: 'text-mint bg-mint/15', Icon: IconCheck }
  return { label: 'Xato', tone: 'text-rose bg-rose/15', Icon: IconX }
}

function brainHero(result: BrainResult): { title: string; sub: string } {
  const ratio = result.total_questions > 0 ? result.correct_count / result.total_questions : 0
  if (ratio >= 1) return { title: 'Mukammal!', sub: 'Barcha savollarga to‘g‘ri javob berdingiz.' }
  if (ratio >= 0.6) return { title: 'Zo‘r natija!', sub: 'Tezlik va aniqlik birga ishladi.' }
  if (ratio >= 0.4) return { title: 'Yaxshi urinish!', sub: 'Ertaga yana kuchliroq qaytasiz.' }
  return { title: 'Keyingi safar kuchliroq!', sub: 'Har kun yangi imkoniyat.' }
}

export function ResultScreen({ attemptId }: { attemptId: number }) {
  const { user, config, crew, navigate, refreshProfile, refreshCrew, refreshToday, toast } = useStore()
  const [data, setData] = useState<AttemptResult | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [now, setNow] = useState(() => Date.now())

  const load = useCallback(async () => {
    try {
      const res = await api<AttemptResult>(`/attempts/${attemptId}`)
      setData(res)
      setError('')
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [attemptId])

  useEffect(() => {
    setLoading(true)
    void load()
    void refreshProfile()
    void refreshCrew()
    void refreshToday()
  }, [load, refreshProfile, refreshCrew, refreshToday])

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [])

  useEffect(() => {
    if (!data || data.type !== 'social' || data.finished) return
    const id = window.setInterval(() => {
      void load()
    }, 30000)
    return () => window.clearInterval(id)
  }, [data, load])

  if (loading && !data) {
    return (
      <div className="flex min-h-full items-center justify-center gap-3 px-5">
        <Spinner className="h-6 w-6" />
        <span className="text-sm text-mute">Natija yuklanmoqda…</span>
      </div>
    )
  }

  if (error && !data) {
    return (
      <div className="flex min-h-full flex-col items-center justify-center gap-4 px-5 text-center">
        <ErrorBox message={error} />
        <div className="flex gap-2">
          <Button variant="soft" onClick={() => navigate({ name: 'home' })}>
            Bosh sahifa
          </Button>
          <Button onClick={() => void load()}>Qayta urinish</Button>
        </div>
      </div>
    )
  }

  if (!data) return null

  const myCrewCode = user?.crew?.invite_code ?? null
  const botUsername = config?.bot_username ?? null
  const inviteLink = botUsername
    ? myCrewCode
      ? `https://t.me/${botUsername}?startapp=${myCrewCode}`
      : `https://t.me/${botUsername}`
    : null

  function handleShare(xp: number) {
    if (!inviteLink) {
      toast('Bot havolasi hali sozlanmagan.', 'error')
      return
    }
    const text = `DAVRA'da bugun ${xp} XP yig'dim! Kel, sen ham crew'ing bilan qatnash 👇`
    shareUrl(inviteLink, text)
    track('invite_shared', { from: 'result', has_crew_code: Boolean(myCrewCode) })
  }

  return (
    <div className="px-4 pt-4 pb-8 md:px-5">
      <div className="mb-4 flex items-center justify-between">
        <button
          type="button"
          onClick={() => navigate({ name: 'home' })}
          className="flex h-10 items-center gap-1 rounded-2xl border border-white/10 bg-ink-800/70 px-3 text-sm text-mute transition hover:text-cream"
        >
          <IconX className="h-4 w-4" />
          Yopish
        </button>
        <span className="kicker">Natija</span>
        <span className="w-10" />
      </div>

      {data.type === 'brain' ? (
        <BrainView result={data} />
      ) : (
        <SocialView result={data} now={now} onAnswer={() => navigate({ name: 'social' })} />
      )}

      {data.crew ? <CrewCard crew={data.crew} /> : null}

      <div className="mt-5 flex flex-col gap-2.5">
        {data.type === 'brain' && data.in_progress ? (
          <Button variant="violet" size="lg" full onClick={() => navigate({ name: 'brain' })}>
            Davom ettirish
          </Button>
        ) : null}
        <Button
          variant="soft"
          size="lg"
          full
          disabled={!inviteLink}
          onClick={() => handleShare(data.xp)}
        >
          <IconShare className="h-4 w-4" />
          Do&apos;stlarni taklif qilish
        </Button>
        <Button variant="primary" size="lg" full onClick={() => navigate({ name: 'home' })}>
          Bosh sahifa
        </Button>
      </div>

      {crew ? (
        <button
          type="button"
          onClick={() => navigate({ name: 'leaderboard' })}
          className="mt-4 w-full text-center text-xs font-semibold text-lime/90 hover:text-lime"
        >
          Haftalik reytingni ko&apos;rish →
        </button>
      ) : null}
    </div>
  )
}

function BrainView({ result }: { result: BrainResult }) {
  const hero = brainHero(result)
  return (
    <>
      <div className="animate-pop flex flex-col items-center text-center">
        <Chip tone="violet">
          <IconBolt className="h-3 w-3" /> Brain Battle
        </Chip>
        {result.in_progress ? (
          <>
            <h2 className="mt-3 font-display text-2xl leading-snug text-cream">Urinish tugamagan</h2>
            <p className="mt-1.5 text-sm text-mute">
              {result.answered_count}/{result.total_questions} savolga javob berdingiz. Vaqt tugashidan
              oldin davom ettiring.
            </p>
          </>
        ) : (
          <>
            <h2 className="mt-3 font-display text-2xl leading-snug text-cream">{hero.title}</h2>
            <p className="mt-1 text-sm text-mute">{hero.sub}</p>
            <div className="mt-4 flex items-baseline gap-2">
              <span className="font-display text-5xl text-lime">+{formatNum(result.xp)}</span>
              <span className="font-display text-lg text-lime/70">XP</span>
            </div>
            <p className="mt-1 text-xs text-mute">
              {result.correct_count}/{result.total_questions} to&apos;g&apos;ri javob
            </p>
            {result.flagged ? (
              <p className="mt-3 rounded-xl border border-amber/30 bg-amber/10 px-3 py-2 text-[11.5px] leading-snug text-amber">
                Urinish juda tez yakunlangani uchun tekshiruvga qo&apos;yildi. Natija keyinroq tasdiqlanadi.
              </p>
            ) : null}
          </>
        )}
      </div>

      <div className="mt-5 flex flex-col gap-2">
        {result.answers.map((a) => {
          const state = answerState(a)
          const StateIcon = state.Icon
          const correctText =
            a.correct_option != null && !(a.is_correct && !a.timed_out)
              ? a.options[a.correct_option]
              : null
          return (
            <div key={a.question_id} className="rounded-2xl border border-white/8 bg-ink-850/70 p-3.5">
              <div className="flex items-start gap-3">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/6 font-display text-xs text-cream/70">
                  {a.position}
                </span>
                <p className="flex-1 text-[13.5px] leading-snug text-cream">{a.text}</p>
                <span
                  className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${state.tone}`}
                >
                  <StateIcon className="h-3 w-3" />
                  {state.label}
                </span>
              </div>
              {a.answered && !(a.is_correct && !a.timed_out) && a.chosen_option != null ? (
                <p className="mt-2 pl-10 text-[12px] leading-snug text-mute">
                  Sizning javobingiz:{' '}
                  <span className="text-cream/80">{a.options[a.chosen_option]}</span>
                </p>
              ) : null}
              {correctText ? (
                <p className="mt-1 pl-10 text-[12px] leading-snug text-mute">
                  To&apos;g&apos;ri javob: <span className="text-mint">{correctText}</span>
                </p>
              ) : null}
            </div>
          )
        })}
      </div>

      {result.in_progress ? (
        <p className="mt-3 text-center text-[11px] text-mute">
          Qaytganingizda qolgan savoldan davom etasiz.
        </p>
      ) : null}
    </>
  )
}

function SocialView({
  result,
  now,
  onAnswer,
}: {
  result: SocialResult
  now: number
  onAnswer: () => void
}) {
  const question = result.question
  const counts = new Map(result.option_counts.map((c) => [c.option, c.count]))
  const maxCount = Math.max(1, ...result.option_counts.map((c) => c.count))
  const majorityText =
    question && result.majority_option != null ? question.options[result.majority_option] : null

  if (!result.revealed) {
    const countdown = timeUntilTashkentMidnight(new Date(now))
    return (
      <div className="flex flex-col items-center text-center">
        <Chip tone="coral">
          <IconUsers className="h-3 w-3" /> Social Battle
        </Chip>
        {result.answered ? (
          <>
            <span className="mt-4 flex h-16 w-16 items-center justify-center rounded-3xl border border-coral/30 bg-coral/15 text-coral">
              <IconLock className="h-8 w-8" />
            </span>
            <h2 className="mt-3 font-display text-2xl leading-snug text-cream">
              Javobingiz yashirin!
            </h2>
            <p className="mt-1.5 max-w-[320px] text-sm text-mute">
              Crew ko&apos;pchiligi nimani tanlaganini bugun <span className="text-cream">00:00</span>{' '}
              (Toshkent) da bilib olasiz.
            </p>
            <p className="mt-4 font-display text-2xl tabular-nums text-coral">{countdown}</p>
            <p className="text-[11px] text-mute">natija ochilishiga qoldi</p>
          </>
        ) : (
          <>
            <h2 className="mt-3 font-display text-2xl leading-snug text-cream">
              Siz hali javob bermadingiz
            </h2>
            <p className="mt-1.5 text-sm text-mute">
              Savolga javob bering — u 00:00 gacha yashirin qoladi.
            </p>
            <Button variant="coral" className="mt-4" onClick={onAnswer}>
              Javob berish
            </Button>
          </>
        )}

        <div className="mt-5 w-full max-w-[320px] rounded-2xl border border-white/8 bg-ink-850/70 p-4 text-left">
          <div className="mb-2 flex items-baseline justify-between text-xs text-mute">
            <span>Ishtirokchilar</span>
            <span>
              <span className="font-semibold text-cream">{result.participants}</span> /{' '}
              {Math.max(result.needed, result.participants)}
            </span>
          </div>
          <ProgressBar
            value={result.participants / Math.max(result.needed, result.participants, 1)}
            tone="coral"
          />
          <p className="mt-2 text-[11px] leading-snug text-mute">
            {result.participants >= result.needed
              ? 'Natija 00:00 da hisoblanadi.'
              : `Natija hisoblanishi uchun kamida ${result.needed} ishtirokchi kerak.`}
          </p>
        </div>
      </div>
    )
  }

  const enough = result.participants >= result.needed
  let headline = ''
  let detail = ''
  if (!enough) {
    headline = 'Ishtirokchilar yetarli emas'
    detail = `Kamida ${result.needed} kishi kerak edi, ${result.participants} kishi qatnashdi. Bu safar XP berilmadi.`
  } else if (result.tie) {
    headline = 'Durang!'
    detail = "Crew ikki teng yarimga bo'lindi — bu safar ko'pchilik aniqlanmadi."
  } else if (majorityText) {
    headline = `Ko‘pchilik «${majorityText}» dedi`
    if (!result.answered) detail = 'Siz bu safar qatnashmadingiz.'
    else if (result.xp > 0) detail = "Siz ham ko'pchilik qatoridan joy oldingiz!"
    else detail = "Sizning javobingiz ko'pchilikdan farq qildi."
  } else {
    headline = 'Natija'
    detail = ''
  }

  return (
    <>
      <div className="text-center">
        <Chip tone="coral">
          <IconUsers className="h-3 w-3" /> Social Battle · ochildi
        </Chip>
        <h2 className="mt-3 font-display text-2xl leading-snug text-cream">{headline}</h2>
        {detail ? <p className="mx-auto mt-1.5 max-w-[330px] text-sm text-mute">{detail}</p> : null}
        {result.xp > 0 ? (
          <div className="mt-3 flex items-baseline justify-center gap-2">
            <span className="font-display text-4xl text-coral">+{formatNum(result.xp)}</span>
            <span className="font-display text-base text-coral/70">XP</span>
          </div>
        ) : null}
        {result.answered && question && result.answer_option != null ? (
          <p className="mt-2 text-xs text-mute">
            Sizning javobingiz:{' '}
            <span className="font-semibold text-cream">{question.options[result.answer_option]}</span>
          </p>
        ) : null}
      </div>

      {question ? (
        <div className="mt-5">
          <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-coral/80">
            Savol
          </p>
          <p className="mb-3 text-[14px] leading-snug text-cream">{question.text}</p>
          <div className="flex flex-col gap-2.5">
            {question.options.map((opt, i) => {
              const count = counts.get(i) ?? 0
              const pct = count === 0 ? 0 : Math.round((count / result.participants) * 100)
              const isMajority = !result.tie && result.majority_option === i && enough
              const isMine = result.answer_option === i
              return (
                <div
                  key={i}
                  className={`relative overflow-hidden rounded-2xl border px-4 py-3 ${
                    isMajority
                      ? 'border-coral/50 bg-ink-800/80'
                      : 'border-white/8 bg-ink-850/60'
                  }`}
                >
                  <div
                    className={`absolute inset-y-0 left-0 transition-[width] duration-700 ${
                      isMajority ? 'bg-coral/20' : 'bg-white/6'
                    }`}
                    style={{ width: `${Math.max(count === 0 ? 0 : 4, (count / maxCount) * 100)}%` }}
                  />
                  <div className="relative flex items-center gap-3">
                    <span
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg font-display text-xs ${
                        isMajority ? 'bg-coral text-ink-950' : 'bg-ink-950/50 text-cream/70'
                      }`}
                    >
                      {OPTION_LETTERS[i] ?? i + 1}
                    </span>
                    <span className="flex-1 text-[14px] leading-snug text-cream">{opt}</span>
                    {isMine ? <Chip tone="lime">Siz</Chip> : null}
                    <span className="w-14 shrink-0 text-right text-xs text-mute">
                      <span className="font-semibold text-cream">{count}</span> · {pct}%
                    </span>
                  </div>
                </div>
              )
            })}
          </div>
          <p className="mt-3 text-center text-[11px] text-mute">
            {result.participants} ishtirokchi · kamida {result.needed} kishi kerak
          </p>
        </div>
      ) : null}
    </>
  )
}
