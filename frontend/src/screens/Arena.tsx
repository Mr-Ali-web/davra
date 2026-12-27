import { useCallback, useEffect, useRef, useState } from 'react'
import { api, errorMessage } from '../lib/api'
import { formatNum, relativeDayLabel } from '../lib/format'
import { haptic } from '../lib/telegram'
import { useStore } from '../state/store'
import type { Duel, DuelsData, UserSearchItem } from '../types'
import {
  IconBolt,
  IconChevronRight,
  IconSwords,
  IconTrophy,
  IconUsers,
} from '../components/Icons'
import { Avatar, Button, Card, Chip, ErrorBox, Spinner } from '../components/ui'

function opponentOf(duel: Duel): { id: number; name: string; avatar: string; username: string | null; level: number } | null {
  return duel.my_role === 'creator' ? duel.opponent : duel.creator
}

const RESULT_LABEL: Record<string, { text: string; cls: string }> = {
  win: { text: "G'alaba", cls: 'bg-lime/20 text-lime border-lime/30' },
  loss: { text: "Mag'lubiyat", cls: 'bg-rose/15 text-rose border-rose/30' },
  draw: { text: 'Durang', cls: 'bg-amber/20 text-amber border-amber/30' },
}

function historyLabel(duel: Duel): { text: string; cls: string } {
  if (duel.status === 'completed' && duel.result) return RESULT_LABEL[duel.result]
  if (duel.status === 'declined') return { text: 'Rad etildi', cls: 'bg-white/8 text-mute border-white/10' }
  if (duel.status === 'expired') return { text: 'Muddati tugadi', cls: 'bg-white/8 text-mute border-white/10' }
  return { text: duel.status, cls: 'bg-white/8 text-mute border-white/10' }
}

export function Arena() {
  const { navigate, toast, refreshProfile } = useStore()
  const [data, setData] = useState<DuelsData | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState<number | null>(null)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<UserSearchItem[]>([])
  const [searching, setSearching] = useState(false)
  const [searchError, setSearchError] = useState('')
  const [challenging, setChallenging] = useState<number | null>(null)
  const timer = useRef<number | null>(null)

  const load = useCallback(async () => {
    setError('')
    try {
      const res = await api<DuelsData>('/api/duels')
      setData(res)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    if (timer.current) window.clearTimeout(timer.current)
    const q = query.trim()
    if (q.length < 2) {
      setResults([])
      setSearching(false)
      return
    }
    setSearching(true)
    setSearchError('')
    timer.current = window.setTimeout(async () => {
      try {
        const res = await api<{ items: UserSearchItem[] }>(`/api/users/search?q=${encodeURIComponent(q)}`)
        setResults(res.items)
      } catch (err) {
        setSearchError(errorMessage(err))
      } finally {
        setSearching(false)
      }
    }, 300)
    return () => {
      if (timer.current) window.clearTimeout(timer.current)
    }
  }, [query])

  async function respond(duel: Duel, action: 'accept' | 'decline') {
    setBusyId(duel.id)
    try {
      await api(`/api/duels/${duel.id}/${action}`, { method: 'POST' })
      haptic('light')
      toast(action === 'accept' ? 'Duel qabul qilindi!' : 'Duel rad etildi.', action === 'accept' ? 'success' : 'info')
      await load()
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setBusyId(null)
    }
  }

  async function challenge(userId: number) {
    setChallenging(userId)
    try {
      await api('/api/duels', { method: 'POST', body: { opponent_id: userId } })
      haptic('success')
      toast('Duel chaqiruvi yuborildi!', 'success')
      setQuery('')
      setResults([])
      await load()
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setChallenging(null)
    }
  }

  const hasActiveWith = new Set<number>()
  if (data) {
    for (const d of [...data.outgoing, ...data.active, ...data.incoming]) {
      const other = opponentOf(d)
      if (other) hasActiveWith.add(other.id)
    }
  }

  return (
    <div className="px-4 pt-5 pb-6 md:px-5">
      <header className="mb-4 flex items-center gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-coral/30 to-violet/30 text-coral">
          <IconSwords className="h-6 w-6" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="kicker text-coral">Arena · Social War</p>
          <h1 className="font-display text-xl leading-tight text-cream">Duel maydoni</h1>
        </div>
        <button
          type="button"
          onClick={() => navigate({ name: 'world' })}
          className="flex items-center gap-1 rounded-xl border border-violet/30 bg-violet/15 px-3 py-2 text-xs font-semibold text-violet-soft"
        >
          <IconTrophy className="h-4 w-4" /> Dunyo
        </button>
      </header>

      {error ? (
        <div className="mb-4">
          <ErrorBox message={error} />
        </div>
      ) : null}

      {loading && !data ? (
        <div className="flex justify-center py-10">
          <Spinner className="h-6 w-6" />
        </div>
      ) : data ? (
        <>
          <div className="mb-4 grid grid-cols-3 gap-2">
            <div className="rounded-2xl border border-white/8 bg-ink-850/60 px-3 py-2.5 text-center">
              <p className="font-display text-lg text-cream">{data.stats.duels_played}</p>
              <p className="text-[10px] text-mute">Duel</p>
            </div>
            <div className="rounded-2xl border border-lime/20 bg-lime/10 px-3 py-2.5 text-center">
              <p className="font-display text-lg text-lime">{data.stats.duels_won}</p>
              <p className="text-[10px] text-mute">G&apos;alaba</p>
            </div>
            <div className="rounded-2xl border border-white/8 bg-ink-850/60 px-3 py-2.5 text-center">
              <p className="font-display text-lg text-cream">{data.stats.duels_lost}</p>
              <p className="text-[10px] text-mute">Mag&apos;lubiyat</p>
            </div>
          </div>

          {data.today ? (
            <Card className="mb-4 border-violet/25 bg-gradient-to-br from-violet/20 to-ink-800/80 p-4">
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-violet/20 text-violet-soft">
                  <IconBolt className="h-5 w-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] text-mute">Bugungi duel maydoni</p>
                  <p className="font-display text-[15px] text-cream">
                    Brain Battle{data.today.theme ? ` · ${data.today.theme}` : ''}
                  </p>
                  <p className="mt-0.5 text-xs text-mute">
                    Duel — bugungi Brain Battle&apos;da raqib bilan bir xil 5 savol. Ko&apos;proq XP to&apos;plagan yutadi.
                  </p>
                </div>
              </div>
              {data.today.my_attempt?.finished ? (
                <div className="mt-3 flex items-center gap-2 rounded-xl bg-ink-950/40 px-3 py-2 text-xs">
                  <Chip tone="mint">Bajarildi</Chip>
                  <span className="text-mute">Sizning XP:</span>
                  <span className="font-display text-lime">{formatNum(data.today.my_attempt.xp ?? 0)}</span>
                </div>
              ) : (
                <Button
                  size="sm"
                  variant="violet"
                  full
                  className="mt-3"
                  onClick={() => navigate({ name: 'brain' })}
                >
                  {data.today.my_attempt ? 'Brain Battle’ni davom ettirish' : 'Brain Battle’ni o’ynash'}
                </Button>
              )}
            </Card>
          ) : null}

          {data.incoming.length > 0 ? (
            <section className="mb-4">
              <h2 className="mb-2 font-display text-base text-cream">Sizni duelga chaqirishdi</h2>
              <div className="flex flex-col gap-2.5">
                {data.incoming.map((duel) => {
                  const other = opponentOf(duel)
                  if (!other) return null
                  return (
                    <Card key={duel.id} className="border-coral/30 bg-gradient-to-br from-coral/15 to-ink-850/80 p-4">
                      <div className="flex items-center gap-3">
                        <Avatar emoji={other.avatar} seed={other.name} size="md" />
                        <div className="min-w-0 flex-1">
                          <button
                            type="button"
                            onClick={() => navigate({ name: 'user', userId: other.id })}
                            className="truncate font-display text-[15px] text-cream"
                          >
                            {other.name}
                          </button>
                          <p className="text-[11px] text-mute">
                            Lv {other.level} · {duel.theme || 'Brain Battle'}
                          </p>
                        </div>
                        <IconSwords className="h-5 w-5 text-coral" />
                      </div>
                      <div className="mt-3 flex gap-2">
                        <Button
                          size="sm"
                          full
                          loading={busyId === duel.id}
                          disabled={!duel.can_accept}
                          onClick={() => respond(duel, 'accept')}
                        >
                          Qabul qilish
                        </Button>
                        <Button
                          size="sm"
                          variant="soft"
                          full
                          disabled={busyId === duel.id}
                          onClick={() => respond(duel, 'decline')}
                        >
                          Rad etish
                        </Button>
                      </div>
                    </Card>
                  )
                })}
              </div>
            </section>
          ) : null}

          {data.active.length > 0 ? (
            <section className="mb-4">
              <h2 className="mb-2 font-display text-base text-cream">Faol duellar</h2>
              <div className="flex flex-col gap-2.5">
                {data.active.map((duel) => {
                  const other = opponentOf(duel)
                  if (!other) return null
                  return (
                    <Card key={duel.id} className="border-white/10 p-4">
                      <div className="flex items-center gap-3">
                        <Avatar emoji={other.avatar} seed={other.name} size="sm" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-cream">{other.name}</p>
                          <p className="text-[11px] text-mute">
                            {duel.my_finished
                              ? duel.opponent_finished
                                ? 'Ikkalangiz ham o‘ynadingiz'
                                : `Siz tugatdingiz (${formatNum(duel.my_xp ?? 0)} XP) · raqib kutilmoqda`
                              : duel.opponent_finished
                                ? 'Raqib tugatdi · navbat sizda'
                                : 'Ikkalangiz ham hali o‘ynamagansiz'}
                          </p>
                        </div>
                        {!duel.my_finished ? (
                          <Button size="sm" variant="violet" onClick={() => navigate({ name: 'brain' })}>
                            O&apos;ynash
                          </Button>
                        ) : (
                          <Chip tone="amber">Kutilmoqda</Chip>
                        )}
                      </div>
                    </Card>
                  )
                })}
              </div>
            </section>
          ) : null}

          <section className="mb-4">
            <h2 className="mb-2 font-display text-base text-cream">Raqib chaqirish</h2>
            <div className="relative">
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Ism yoki @username yozing"
                className="h-11 w-full rounded-2xl border border-white/10 bg-ink-850/70 px-4 text-sm text-cream placeholder:text-mute focus:border-lime/50 focus:outline-none"
              />
              {searching ? (
                <span className="absolute right-3 top-1/2 -translate-y-1/2">
                  <Spinner className="h-4 w-4" />
                </span>
              ) : null}
            </div>
            {searchError ? (
              <div className="mt-2">
                <ErrorBox message={searchError} />
              </div>
            ) : null}
            {results.length > 0 ? (
              <div className="mt-2 flex flex-col gap-2">
                {results.map((item) => {
                  const busy = hasActiveWith.has(item.id)
                  return (
                    <div
                      key={item.id}
                      className="flex items-center gap-3 rounded-2xl border border-white/8 bg-ink-850/60 px-3 py-2.5"
                    >
                      <button
                        type="button"
                        onClick={() => navigate({ name: 'user', userId: item.id })}
                        className="flex min-w-0 flex-1 items-center gap-3 text-left"
                      >
                        <Avatar emoji={item.avatar} seed={item.name} size="sm" />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-cream">{item.name}</p>
                          {item.username ? (
                            <p className="truncate text-[11px] text-mute">@{item.username}</p>
                          ) : null}
                        </div>
                      </button>
                      <Button
                        size="sm"
                        variant={busy ? 'soft' : 'primary'}
                        disabled={busy}
                        loading={challenging === item.id}
                        onClick={() => challenge(item.id)}
                      >
                        {busy ? 'Duel bor' : 'Chaqirish'}
                      </Button>
                    </div>
                  )
                })}
              </div>
            ) : query.trim().length >= 2 && !searching ? (
              <p className="mt-2 px-1 text-xs text-mute">Bu ism bilan hech kim topilmadi.</p>
            ) : null}
          </section>

          {data.outgoing.length > 0 ? (
            <section className="mb-4">
              <h2 className="mb-2 font-display text-base text-cream">Yuborilgan chaqiriqlar</h2>
              <div className="flex flex-col gap-2">
                {data.outgoing.map((duel) => {
                  const other = opponentOf(duel)
                  if (!other) return null
                  return (
                    <div
                      key={duel.id}
                      className="flex items-center gap-3 rounded-2xl border border-white/8 bg-ink-850/60 px-3 py-2.5"
                    >
                      <Avatar emoji={other.avatar} seed={other.name} size="sm" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-cream">{other.name}</p>
                        <p className="text-[11px] text-mute">Javob kutilmoqda</p>
                      </div>
                      <Chip tone="amber">Kutilmoqda</Chip>
                    </div>
                  )
                })}
              </div>
            </section>
          ) : null}

          <section>
            <h2 className="mb-2 font-display text-base text-cream">Duel tarixi</h2>
            {data.history.length === 0 ? (
              <Card className="p-5 text-center">
                <IconUsers className="mx-auto mb-2 h-7 w-7 text-mute" />
                <p className="text-sm text-mute">
                  Hali duellar yo&apos;q. Do&apos;stingizni chaqiring yoki birinchi duelni boshlang.
                </p>
              </Card>
            ) : (
              <div className="flex flex-col gap-2">
                {data.history.map((duel) => {
                  const other = opponentOf(duel)
                  const label = historyLabel(duel)
                  return (
                    <div
                      key={duel.id}
                      className="flex items-center gap-3 rounded-2xl border border-white/8 bg-ink-850/60 px-3.5 py-3"
                    >
                      <Avatar emoji={other?.avatar} seed={other?.name} size="sm" />
                      <button
                        type="button"
                        onClick={() => other && navigate({ name: 'user', userId: other.id })}
                        className="min-w-0 flex-1 text-left"
                      >
                        <p className="truncate text-sm font-semibold text-cream">
                          {other?.name ?? 'Raqib'}
                        </p>
                        <p className="text-[11px] text-mute">
                          {duel.date && data.today ? relativeDayLabel(duel.date, new Date().toISOString().slice(0, 10)) : duel.date}
                          {duel.status === 'completed' && duel.my_xp !== null && duel.opponent_xp !== null
                            ? ` · ${formatNum(duel.my_xp)} : ${formatNum(duel.opponent_xp)} XP`
                            : ''}
                        </p>
                      </button>
                      <div className="flex flex-col items-end gap-1">
                        <span className={`rounded-lg border px-2 py-0.5 text-[10px] font-semibold ${label.cls}`}>
                          {label.text}
                        </span>
                        {duel.xp_bonus > 0 ? (
                          <span className="text-[10px] font-semibold text-lime">+{duel.xp_bonus} XP</span>
                        ) : null}
                      </div>
                      <IconChevronRight className="h-4 w-4 text-mute" />
                    </div>
                  )
                })}
              </div>
            )}
          </section>
        </>
      ) : null}
    </div>
  )
}
