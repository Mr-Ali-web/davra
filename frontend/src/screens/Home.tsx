import { useEffect, useState } from 'react'
import { formatNum, formatWeekRange, levelTitle } from '../lib/format'
import { useStore } from '../state/store'
import { IconBolt, IconChevronRight, IconCrown, IconGlobe, IconInfo, IconSwords, IconUsers, IconX } from '../components/Icons'
import { Avatar, Button, Card, Chip, ErrorBox, ProgressBar } from '../components/ui'
import { RulesSheet } from '../components/RulesSheet'

export function Home() {
  const { user, crew, today, pendingInvite, navigate, refreshAll, clearPendingInvite } = useStore()
  const [rulesOpen, setRulesOpen] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  async function load() {
    setError('')
    try {
      await refreshAll()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ma’lumotlarni yuklab bo‘lmadi.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (!user) return null

  const brain = today?.brain ?? null
  const social = today?.social ?? null
  const brainAttempt = brain?.attempt ?? null
  const socialAttempt = social?.attempt ?? null

  const levelPct = user.level_span > 0 ? user.level_xp / user.level_span : 0

  return (
    <div className="px-4 pt-5 pb-6 md:px-5">
      <header className="mb-5 flex items-center gap-3">
        <button type="button" onClick={() => navigate({ name: 'profile' })} aria-label="Profil">
          <Avatar emoji={user.avatar} seed={user.name} size="md" />
        </button>
        <div className="min-w-0 flex-1">
          <p className="text-xs text-mute">Assalomu alaykum,</p>
          <p className="truncate font-display text-[17px] leading-tight text-cream">{user.name}</p>
        </div>
        <button type="button" onClick={() => navigate({ name: 'profile' })}>
          <Chip tone="lime">Lv {user.level}</Chip>
        </button>
      </header>

      {pendingInvite ? (
        <Card className="mb-4 border-lime/30 bg-gradient-to-br from-lime/12 to-ink-800/80 p-4">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-lime/15 text-lime">
              <IconUsers className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-cream">Sizni jamoaga taklif qilishdi</p>
              <p className="mt-0.5 text-xs text-mute">
                Kod: <span className="font-mono font-semibold text-lime">{pendingInvite}</span>
              </p>
              <div className="mt-3 flex gap-2">
                <Button size="sm" onClick={() => navigate({ name: 'crew' })}>
                  Qo&apos;shilish
                </Button>
                <Button size="sm" variant="ghost" onClick={clearPendingInvite}>
                  Keyinroq
                </Button>
              </div>
            </div>
            <button
              type="button"
              onClick={clearPendingInvite}
              className="rounded-lg p-1 text-mute hover:text-cream"
              aria-label="Yopish"
            >
              <IconX className="h-4 w-4" />
            </button>
          </div>
        </Card>
      ) : null}

      {error ? (
        <div className="mb-4">
          <ErrorBox message={error} />
        </div>
      ) : null}

      {crew ? (
        <section className="relative mb-5 overflow-hidden rounded-3xl border border-violet/25 bg-gradient-to-br from-violet/35 via-ink-800 to-ink-850 p-5">
          <div className="pointer-events-none absolute -right-10 -top-14 h-40 w-40 rounded-full bg-violet/40 blur-3xl" />
          <div className="relative">
            <div className="mb-3 flex items-center justify-between gap-2">
              <span className="kicker text-violet-soft">Sizning crew</span>
              <Chip tone="violet">
                <IconCrown className="h-3 w-3" /> #{crew.weekly.rank ?? '—'} reyting
              </Chip>
            </div>
            <h2 className="truncate font-display text-2xl leading-tight text-cream">{crew.name}</h2>
            <p className="mt-1 text-xs text-mute">
              {formatWeekRange(crew.weekly.week_start, crew.weekly.week_end)} ·{' '}
              {crew.member_count}/{crew.max_members} a&apos;zo
            </p>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <div className="rounded-2xl bg-ink-950/35 p-3">
                <p className="text-[11px] text-mute">Haftalik XP</p>
                <p className="font-display text-xl text-lime">{formatNum(crew.weekly.xp)}</p>
              </div>
              <div className="rounded-2xl bg-ink-950/35 p-3">
                <p className="text-[11px] text-mute">Bugun</p>
                <p className="font-display text-xl text-cream">{formatNum(crew.today_xp)}</p>
              </div>
            </div>
            <Button
              variant="soft"
              size="sm"
              full
              className="mt-4"
              onClick={() => navigate({ name: 'crew' })}
            >
              Crew&apos;ni ko&apos;rish
              <IconChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </section>
      ) : (
        <Card className="mb-5 border-violet/25 bg-gradient-to-br from-violet/20 to-ink-800/80 p-5">
          <div className="mb-1 flex items-center gap-2">
            <IconUsers className="h-5 w-5 text-violet-soft" />
            <span className="kicker text-violet-soft">Crew kerak</span>
          </div>
          <h2 className="font-display text-xl leading-snug text-cream">Crew tuzing va birga ko&apos;tariling</h2>
          <p className="mt-1.5 text-[13px] leading-snug text-mute">
            3–10 kishilik jamoa. Har kuni eng yaxshi 5 a&apos;zo XPsi navbatdagi haftalik reytingga qo&apos;shiladi.
          </p>
          <Button size="sm" className="mt-4" onClick={() => navigate({ name: 'crew' })}>
            Crew tuzish yoki qo&apos;shilish
          </Button>
        </Card>
      )}

      <div className="mb-5 grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => navigate({ name: 'arena' })}
          className="group relative overflow-hidden rounded-3xl border border-coral/30 bg-gradient-to-br from-coral/25 via-ink-800 to-ink-850 p-4 text-left transition active:scale-[0.98]"
        >
          <div className="pointer-events-none absolute -right-6 -top-8 h-24 w-24 rounded-full bg-coral/30 blur-2xl transition group-hover:bg-coral/45" />
          <span className="relative flex h-10 w-10 items-center justify-center rounded-2xl bg-coral/20 text-coral">
            <IconSwords className="h-5 w-5" />
          </span>
          <p className="relative mt-3 font-display text-[15px] leading-tight text-cream">Arena</p>
          <p className="relative mt-0.5 text-[11px] text-mute">Duelga chaqir, g&apos;alaba qozon</p>
        </button>
        <button
          type="button"
          onClick={() => navigate({ name: 'world' })}
          className="group relative overflow-hidden rounded-3xl border border-sky/30 bg-gradient-to-br from-sky/25 via-ink-800 to-ink-850 p-4 text-left transition active:scale-[0.98]"
        >
          <div className="pointer-events-none absolute -right-6 -top-8 h-24 w-24 rounded-full bg-sky/30 blur-2xl transition group-hover:bg-sky/45" />
          <span className="relative flex h-10 w-10 items-center justify-center rounded-2xl bg-sky/20 text-sky">
            <IconGlobe className="h-5 w-5" />
          </span>
          <p className="relative mt-3 font-display text-[15px] leading-tight text-cream">Dunyo xaritasi</p>
          <p className="relative mt-0.5 text-[11px] text-mute">Mavsumda hudud egallang</p>
        </button>
      </div>

      <div className="mb-3 flex items-center justify-between">
        <h3 className="font-display text-base text-cream">Bugungi o&apos;yinlar</h3>
        <span className="text-[11px] text-mute">
          {loading && !today ? 'Yuklanmoqda…' : 'Har kuni yangilanadi'}
        </span>
      </div>

      <div className="flex flex-col gap-3">
        <Card className="relative overflow-hidden border-violet/25 p-4">
          <div className="pointer-events-none absolute -right-8 -top-10 h-28 w-28 rounded-full bg-violet/30 blur-2xl" />
          <div className="relative">
            <div className="flex items-start gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-violet/20 text-violet-soft">
                <IconBolt className="h-6 w-6" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <h4 className="font-display text-[15px] text-cream">Brain Battle</h4>
                  {brainAttempt ? (
                    <Chip tone={brainAttempt.status === 'in_progress' ? 'amber' : 'mint'}>
                      {brainAttempt.status === 'in_progress' ? 'Davom etmoqda' : `+${brainAttempt.xp} XP`}
                    </Chip>
                  ) : (
                    <Chip tone="violet">{brain?.total_questions ?? 5} savol</Chip>
                  )}
                </div>
                <p className="mt-0.5 text-xs text-mute">
                  {brain?.theme ? `${brain.theme} · ` : ''}Har savolga 15 soniya, tez javob — ko&apos;p XP
                </p>
              </div>
            </div>

            {!brain ? (
              <p className="mt-3 rounded-xl bg-ink-950/40 px-3 py-2 text-xs text-mute">
                Bugungi Brain Battle topilmadi. Ertaga qaytib keling.
              </p>
            ) : brainAttempt && brainAttempt.status !== 'in_progress' ? (
              <div className="mt-3 flex items-center gap-2">
                <div className="flex-1 text-xs text-mute">
                  {brainAttempt.correct_count}/{brainAttempt.total_questions} to&apos;g&apos;ri ·{' '}
                  <span className="font-semibold text-lime">{brainAttempt.xp} XP</span>
                </div>
                <Button size="sm" variant="soft" onClick={() => navigate({ name: 'result', attemptId: brainAttempt.id })}>
                  Natijani ko&apos;rish
                </Button>
              </div>
            ) : brainAttempt ? (
              <div className="mt-3">
                <ProgressBar value={brainAttempt.answered_count / Math.max(1, brainAttempt.total_questions)} tone="violet" className="mb-3" />
                <Button size="sm" variant="violet" full onClick={() => navigate({ name: 'brain' })}>
                  Davom ettirish ({brainAttempt.answered_count}/{brainAttempt.total_questions})
                </Button>
              </div>
            ) : (
              <Button size="sm" variant="violet" full className="mt-3" onClick={() => navigate({ name: 'brain' })}>
                Boshlash
              </Button>
            )}
          </div>
        </Card>

        <Card className="relative overflow-hidden border-coral/25 p-4">
          <div className="pointer-events-none absolute -right-8 -top-10 h-28 w-28 rounded-full bg-coral/25 blur-2xl" />
          <div className="relative">
            <div className="flex items-start gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-coral/20 text-coral">
                <IconUsers className="h-6 w-6" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <h4 className="font-display text-[15px] text-cream">Social Battle</h4>
                  {socialAttempt?.answered ? (
                    <Chip tone="coral">Javob berildi</Chip>
                  ) : (
                    <Chip tone="coral">Crew bilan</Chip>
                  )}
                </div>
                <p className="mt-0.5 text-xs text-mute">
                  {social?.theme ? `${social.theme} · ` : ''}Crew ko&apos;pchiligi nimani tanlashini toping
                </p>
              </div>
            </div>

            {!social || !social.question ? (
              <p className="mt-3 rounded-xl bg-ink-950/40 px-3 py-2 text-xs text-mute">
                Bugungi Social Battle topilmadi.
              </p>
            ) : !crew ? (
              <div className="mt-3 flex items-center gap-2">
                <p className="flex-1 text-xs text-mute">Ishtirok uchun avval crew kerak.</p>
                <Button size="sm" variant="soft" onClick={() => navigate({ name: 'crew' })}>
                  Crew tuzish
                </Button>
              </div>
            ) : socialAttempt?.answered ? (
              <div className="mt-3 flex items-center gap-2">
                <p className="flex-1 text-xs text-mute">
                  {socialAttempt.participants}/{Math.max(socialAttempt.needed, socialAttempt.participants)} ishtirokchi · natija 00:00 da
                </p>
                <Button size="sm" variant="soft" onClick={() => navigate({ name: 'result', attemptId: socialAttempt.id })}>
                  Tafsilot
                </Button>
              </div>
            ) : (
              <Button size="sm" variant="coral" full className="mt-3" onClick={() => navigate({ name: 'social' })}>
                {socialAttempt ? 'Javob berish' : 'Boshlash'}
              </Button>
            )}
          </div>
        </Card>
      </div>

      <button
        type="button"
        onClick={() => setRulesOpen(true)}
        className="mt-5 flex w-full items-center gap-3 rounded-2xl border border-white/8 bg-ink-850/60 px-4 py-3 text-left transition hover:bg-ink-800"
      >
        <IconInfo className="h-5 w-5 text-mute" />
        <span className="flex-1 text-sm text-cream">O&apos;yin qoidalari</span>
        <IconChevronRight className="h-4 w-4 text-mute" />
      </button>

      <section className="mt-4 rounded-2xl border border-white/8 bg-ink-850/60 p-4">
        <div className="flex items-baseline justify-between gap-2">
          <span className="kicker">Jami tajriba</span>
          <span className="text-[11px] text-mute">{levelTitle(user.level)}</span>
        </div>
        <div className="mt-1.5 flex items-baseline gap-2">
          <span className="font-display text-2xl text-lime">{formatNum(user.total_xp)}</span>
          <span className="text-xs text-mute">XP</span>
        </div>
        <ProgressBar value={levelPct} className="mt-3" />
        <div className="mt-1.5 flex justify-between text-[11px] text-mute">
          <span>Lv {user.level}</span>
          <span>
            {Math.max(0, user.next_level_xp - user.total_xp)} XP keyingi darajaga
          </span>
        </div>
      </section>

      <RulesSheet open={rulesOpen} onClose={() => setRulesOpen(false)} />
    </div>
  )
}
