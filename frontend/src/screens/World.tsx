import { useEffect, useState } from 'react'
import { api, errorMessage } from '../lib/api'
import { formatNum } from '../lib/format'
import { useStore } from '../state/store'
import type { SeasonCrew, SeasonData } from '../types'
import {
  IconChevronLeft,
  IconChevronRight,
  IconCrown,
  IconGlobe,
  IconTrendingUp,
} from '../components/Icons'
import { Card, Chip, ErrorBox, ProgressBar, Spinner } from '../components/ui'

const REGIONS = [
  { name: 'Shimoliy Amerika', mark: 'NA' },
  { name: 'Janubiy Amerika', mark: 'SA' },
  { name: 'Yevropa', mark: 'EU' },
  { name: 'Afrika', mark: 'AF' },
  { name: 'Osiyo', mark: 'AS' },
  { name: 'Okeaniya', mark: 'OC' },
]

const TONES = [
  'from-violet/45 via-violet/15 to-ink-850 border-violet/40 text-violet-soft',
  'from-coral/45 via-coral/15 to-ink-850 border-coral/40 text-coral',
  'from-lime/35 via-lime/10 to-ink-850 border-lime/40 text-lime',
  'from-sky/40 via-sky/10 to-ink-850 border-sky/40 text-sky',
  'from-mint/35 via-mint/10 to-ink-850 border-mint/40 text-mint',
  'from-amber/40 via-amber/10 to-ink-850 border-amber/40 text-amber',
]

function deltaLabel(crew: SeasonCrew): { text: string; cls: string } {
  if (crew.rank_delta === null) return { text: 'Yangi', cls: 'text-mute' }
  if (crew.rank_delta > 0) return { text: `▲ ${crew.rank_delta}`, cls: 'text-lime' }
  if (crew.rank_delta < 0) return { text: `▼ ${Math.abs(crew.rank_delta)}`, cls: 'text-rose' }
  return { text: '—', cls: 'text-mute' }
}

export function World() {
  const { navigate } = useStore()
  const [data, setData] = useState<SeasonData | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let alive = true
    api<SeasonData>('/api/seasons/current')
      .then((res) => {
        if (alive) setData(res)
      })
      .catch((err) => {
        if (alive) setError(errorMessage(err))
      })
      .finally(() => {
        if (alive) setLoading(false)
      })
    return () => {
      alive = false
    }
  }, [])

  const season = data?.season
  const elapsed = season ? season.days_total - season.days_left + 1 : 0
  const pct = season ? elapsed / season.days_total : 0
  const crews = data?.crews ?? []

  return (
    <div className="px-4 pt-5 pb-6 md:px-5">
      <header className="mb-4 flex items-center gap-3">
        <button
          type="button"
          onClick={() => navigate({ name: 'home' })}
          aria-label="Orqaga"
          className="flex h-10 w-10 items-center justify-center rounded-2xl border border-white/10 bg-ink-850/70 text-cream"
        >
          <IconChevronLeft className="h-5 w-5" />
        </button>
        <div className="min-w-0 flex-1">
          <p className="kicker text-sky">Dunyo xaritasi</p>
          <h1 className="truncate font-display text-xl leading-tight text-cream">
            {season ? season.name : 'Mavsum'}
          </h1>
        </div>
        <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-sky/30 to-violet/30 text-sky">
          <IconGlobe className="h-5 w-5" />
        </span>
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
      ) : data && season ? (
        <>
          <Card className="mb-4 border-sky/25 bg-gradient-to-br from-sky/15 via-ink-800 to-ink-850 p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-semibold text-cream">Mavsum {season.key}</p>
              <Chip tone="sky">{season.days_left} kun qoldi</Chip>
            </div>
            <div className="mt-3">
              <ProgressBar value={pct} />
              <p className="mt-1.5 text-[11px] text-mute">
                {season.start} — {season.end} · Har oy yangi mavsum boshlanadi
              </p>
            </div>
          </Card>

          <section className="mb-5">
            <div className="mb-2 flex items-end justify-between">
              <h2 className="font-display text-base text-cream">Hududlar</h2>
              <span className="text-[11px] text-mute">Eng kuchli crew&apos;lar egallaydi</span>
            </div>
            <div className="relative overflow-hidden rounded-3xl border border-sky/15 bg-[radial-gradient(circle_at_30%_20%,rgba(56,189,248,0.16),transparent_55%),radial-gradient(circle_at_80%_80%,rgba(139,92,246,0.18),transparent_55%)] p-3">
              <div className="grid grid-cols-2 gap-2.5">
                {REGIONS.map((region, idx) => {
                  const holder = crews[idx]
                  const tone = TONES[idx % TONES.length]
                  return (
                    <div
                      key={region.name}
                      className={`relative flex min-h-[96px] flex-col justify-between overflow-hidden rounded-2xl border bg-gradient-to-br p-3 ${
                        holder ? tone : 'border-white/10 bg-ink-850/50 text-mute'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[10px] font-semibold uppercase tracking-wider opacity-80">
                          {region.name}
                        </span>
                        <span className="font-mono text-[10px] opacity-60">{region.mark}</span>
                      </div>
                      {holder ? (
                        <div>
                          <p className="truncate font-display text-[13px] leading-tight text-cream">
                            {holder.name}
                          </p>
                          <p className="mt-0.5 text-[11px] font-semibold">
                            #{holder.rank} · {formatNum(holder.season_xp)} XP
                          </p>
                        </div>
                      ) : (
                        <p className="text-[11px]">Egasi yo&apos;q</p>
                      )}
                      {holder && idx === 0 ? (
                        <IconCrown className="absolute right-2 top-8 h-5 w-5 text-amber" />
                      ) : null}
                    </div>
                  )
                })}
              </div>
            </div>
          </section>

          <section>
            <h2 className="mb-2 font-display text-base text-cream">Mavsum jadvali</h2>
            {crews.length === 0 ? (
              <Card className="p-5 text-center">
                <IconTrendingUp className="mx-auto mb-2 h-7 w-7 text-mute" />
                <p className="text-sm text-mute">
                  Bu mavsumda hali hech bir crew XP to&apos;plamagan. Birinchi bo&apos;lib hudud egallang!
                </p>
              </Card>
            ) : (
              <div className="flex flex-col gap-2">
                {crews.map((crew) => {
                  const delta = deltaLabel(crew)
                  return (
                    <div
                      key={crew.crew_id}
                      className={`flex items-center gap-3 rounded-2xl border px-3.5 py-3 ${
                        crew.is_mine
                          ? 'border-lime/35 bg-gradient-to-r from-lime/12 to-ink-850/70'
                          : 'border-white/8 bg-ink-850/60'
                      }`}
                    >
                      <span
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl font-display text-sm ${
                          crew.rank === 1
                            ? 'bg-amber/20 text-amber'
                            : crew.rank === 2
                              ? 'bg-white/12 text-cream'
                              : crew.rank === 3
                                ? 'bg-coral/20 text-coral'
                                : 'bg-white/6 text-mute'
                        }`}
                      >
                        {crew.rank}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-cream">
                          {crew.name}
                          {crew.is_mine ? <span className="ml-1.5 text-[10px] text-lime">sizning</span> : null}
                        </p>
                        <p className="text-[11px] text-mute">
                          {crew.member_count} a&apos;zo · {crew.days_participated} kun faol
                        </p>
                      </div>
                      <div className="flex flex-col items-end">
                        <span className="font-display text-sm text-lime">{formatNum(crew.season_xp)}</span>
                        <span className={`text-[10px] font-semibold ${delta.cls}`}>{delta.text}</span>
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
