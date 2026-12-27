import { useCallback, useEffect, useState } from 'react'
import { api, errorMessage } from '../lib/api'
import { track } from '../lib/analytics'
import { addDays, formatNum, formatWeekRange, mondayOf } from '../lib/format'
import { useStore } from '../state/store'
import type { LeaderboardData, LeaderboardRow } from '../types'
import { IconChevronLeft, IconChevronRight, IconCrown, IconGlobe, IconTrophy } from '../components/Icons'
import { Avatar, Button, Card, Chip, ErrorBox, Spinner } from '../components/ui'

const PODIUM_ORDER = [1, 0, 2]
const PODIUM_HEIGHT = ['h-24', 'h-32', 'h-20']
const MEDALS = ['🥇', '🥈', '🥉']

function CrewBadge({ row, size = 'md' }: { row: LeaderboardRow; size?: 'md' | 'lg' }) {
  return (
    <Avatar
      emoji="🛡️"
      seed={row.name}
      size={size === 'lg' ? 'lg' : 'md'}
      className={row.is_mine ? 'ring-2 ring-lime ring-offset-2 ring-offset-ink-900' : ''}
    />
  )
}

export function Leaderboard() {
  const { today, navigate, refreshToday } = useStore()
  const [offset, setOffset] = useState(0)
  const [data, setData] = useState<LeaderboardData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const baseMonday = today ? mondayOf(today.date) : null

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const weekParam = offset === 0 || !baseMonday ? '' : `?week=${addDays(baseMonday, -7 * offset)}`
      const res = await api<LeaderboardData>(`/leaderboard${weekParam}`)
      setData(res)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [baseMonday, offset])

  useEffect(() => {
    track('leaderboard_viewed')
    void refreshToday().catch(() => undefined)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!today && offset > 0) return
    void load()
  }, [load, today, offset])

  const rows = data?.crews ?? []
  const podium = PODIUM_ORDER.map((i) => rows[i]).filter(Boolean)
  const rest = rows.slice(3)
  const myCrew = data?.my_crew ?? null
  const myInTop = rows.slice(0, 3).some((r) => r.is_mine) || rest.some((r) => r.is_mine)
  const weekLabel =
    offset === 0
      ? 'Shu hafta'
      : data
        ? formatWeekRange(data.week.start, data.week.end)
        : offset === 1
          ? 'O‘tgan hafta'
          : `${offset} hafta oldin`

  return (
    <div className="px-4 pt-5 pb-8 md:px-5">
      <header className="mb-4 flex items-start justify-between gap-3">
        <div>
          <p className="kicker mb-1">Haftalik reyting</p>
          <h1 className="font-display text-2xl leading-tight text-cream">Eng kuchli crew’lar</h1>
        </div>
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-amber/15 text-amber">
          <IconTrophy className="h-6 w-6" />
        </span>
      </header>

      <button
        type="button"
        onClick={() => navigate({ name: 'world' })}
        className="mb-4 flex w-full items-center gap-3 rounded-2xl border border-sky/25 bg-gradient-to-r from-sky/18 via-ink-800 to-ink-850 px-4 py-3 text-left transition active:scale-[0.99]"
      >
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky/20 text-sky">
          <IconGlobe className="h-5 w-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-display text-sm text-cream">Dunyo xaritasi</span>
          <span className="block text-[11px] text-mute">Mavsum jadvali va hududlar</span>
        </span>
        <IconChevronRight className="h-4 w-4 text-mute" />
      </button>

      <div className="mb-4 flex items-center justify-between gap-2 rounded-2xl border border-white/8 bg-ink-850/70 p-1.5">
        <button
          type="button"
          onClick={() => setOffset((o) => o + 1)}
          className="flex h-10 w-10 items-center justify-center rounded-xl text-mute transition hover:bg-white/6 hover:text-cream"
          aria-label="Oldingi hafta"
        >
          <IconChevronLeft className="h-5 w-5" />
        </button>
        <div className="text-center">
          <p className="text-sm font-semibold text-cream">{weekLabel}</p>
          {data ? (
            <p className="text-[11px] text-mute">
              {formatWeekRange(data.week.start, data.week.end)}
              {data.week.is_current ? ' · davom etmoqda' : ''}
            </p>
          ) : null}
        </div>
        <button
          type="button"
          onClick={() => setOffset((o) => Math.max(0, o - 1))}
          disabled={offset === 0}
          className="flex h-10 w-10 items-center justify-center rounded-xl text-mute transition hover:bg-white/6 hover:text-cream disabled:opacity-30"
          aria-label="Keyingi hafta"
        >
          <IconChevronRight className="h-5 w-5" />
        </button>
      </div>

      {error ? (
        <div className="mb-4">
          <ErrorBox message={error} />
          <Button variant="soft" size="sm" className="mt-2" onClick={() => void load()}>
            Qayta urinish
          </Button>
        </div>
      ) : null}

      {loading && !data ? (
        <div className="flex flex-col items-center gap-3 py-12">
          <Spinner className="h-6 w-6" />
          <span className="text-sm text-mute">Reyting yuklanmoqda…</span>
        </div>
      ) : rows.length === 0 ? (
        <Card className="flex flex-col items-center gap-3 p-8 text-center">
          <span className="flex h-16 w-16 items-center justify-center rounded-3xl bg-amber/15 text-amber">
            <IconTrophy className="h-8 w-8" />
          </span>
          <h2 className="font-display text-lg text-cream">Bu hafta hali bo‘sh</h2>
          <p className="text-[13px] leading-snug text-mute">
            Birinchi crew bo‘lib XP yig‘ing — jadvalning eng yuqorisida turasiz.
          </p>
          <Button size="sm" onClick={() => navigate({ name: 'crew' })}>
            Crew tuzish
          </Button>
        </Card>
      ) : (
        <>
          {podium.length > 0 ? (
            <div className="mb-4 flex items-end justify-center gap-2">
              {podium.map((row) => {
                const idx = row.rank - 1
                const isFirst = row.rank === 1
                return (
                  <div key={row.crew_id} className="flex w-1/3 max-w-[130px] flex-col items-center">
                    <span className="mb-1 text-xl" aria-hidden="true">
                      {MEDALS[idx] ?? '🏅'}
                    </span>
                    <CrewBadge row={row} size={isFirst ? 'lg' : 'md'} />
                    <p className="mt-1.5 w-full truncate text-center text-[13px] font-semibold text-cream">
                      {row.name}
                    </p>
                    <p className="text-[11px] font-semibold text-lime">{formatNum(row.weekly_xp)} XP</p>
                    <div
                      className={`mt-2 w-full rounded-t-2xl border border-b-0 ${
                        isFirst
                          ? 'border-lime/30 bg-gradient-to-b from-lime/25 to-lime/5'
                          : 'border-white/10 bg-gradient-to-b from-white/10 to-white/2'
                      } ${PODIUM_HEIGHT[idx] ?? 'h-16'} flex items-start justify-center pt-2`}
                    >
                      <span className="font-display text-lg text-cream/80">#{row.rank}</span>
                    </div>
                  </div>
                )
              })}
            </div>
          ) : null}

          {rest.length > 0 ? (
            <div className="flex flex-col gap-2">
              {rest.map((row) => (
                <div
                  key={row.crew_id}
                  className={`flex items-center gap-3 rounded-2xl border px-3.5 py-3 ${
                    row.is_mine ? 'border-lime/35 bg-lime/8' : 'border-white/8 bg-ink-850/60'
                  }`}
                >
                  <span className="w-6 text-center font-display text-sm text-mute">{row.rank}</span>
                  <CrewBadge row={row} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-cream">
                      {row.name}
                      {row.is_mine ? <span className="ml-1.5 text-[11px] font-normal text-lime">(Sizning)</span> : null}
                    </p>
                    <p className="text-[11px] text-mute">
                      {row.member_count} a’zo · {row.days_participated} kun
                    </p>
                  </div>
                  <p className="font-display text-sm text-lime">{formatNum(row.weekly_xp)}</p>
                </div>
              ))}
            </div>
          ) : null}

          {myCrew && !myInTop ? (
            <Card className="mt-3 border-lime/35 bg-lime/8 p-3.5">
              <div className="flex items-center gap-3">
                <span className="w-8 text-center font-display text-sm text-lime">#{myCrew.rank}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-cream">{myCrew.name}</p>
                  <p className="text-[11px] text-mute">Sizning crew’ingiz</p>
                </div>
                <p className="font-display text-sm text-lime">{formatNum(myCrew.weekly_xp)} XP</p>
              </div>
            </Card>
          ) : null}
        </>
      )}

      <div className="mt-5 flex items-start gap-2 rounded-2xl border border-white/8 bg-ink-850/50 p-4">
        <Chip tone="lime" className="mt-0.5 shrink-0">
          <IconCrown className="h-3 w-3" /> Qoida
        </Chip>
        <p className="text-[11.5px] leading-relaxed text-mute">
          Kunlik hisobda har crew’dan eng kuchli 5 a’zo XPsi qo‘shiladi. Hafta dushanbadan yakshanbagacha.
          XP teng bo‘lsa, ko‘proq kun qatnashgan jamoa yuqorida turadi.
        </p>
      </div>
    </div>
  )
}
