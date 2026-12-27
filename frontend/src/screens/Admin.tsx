import { useCallback, useEffect, useState } from 'react'
import { api, errorMessage } from '../lib/api'
import { formatTimeAgo } from '../lib/format'
import { useStore } from '../state/store'
import type { AdminReport, AdminSummary, FlaggedAttempt } from '../types'
import { IconChevronLeft, IconFlag, IconRefresh, IconShield } from '../components/Icons'
import { Button, Card, Chip, ErrorBox, Spinner } from '../components/ui'

type Tab = 'reports' | 'flagged'
type ReportFilter = 'open' | 'all'

export function Admin() {
  const { user, navigate, toast } = useStore()
  const [tab, setTab] = useState<Tab>('reports')
  const [filter, setFilter] = useState<ReportFilter>('open')
  const [summary, setSummary] = useState<AdminSummary | null>(null)
  const [reports, setReports] = useState<AdminReport[] | null>(null)
  const [flagged, setFlagged] = useState<FlaggedAttempt[] | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [actingId, setActingId] = useState<number | null>(null)

  const loadSummary = useCallback(async () => {
    const res = await api<AdminSummary>('/admin/summary')
    setSummary(res)
  }, [])

  const loadReports = useCallback(async () => {
    const res = await api<{ reports: AdminReport[] }>(`/admin/reports?status=${filter}`)
    setReports(res.reports)
  }, [filter])

  const loadFlagged = useCallback(async () => {
    const res = await api<{ attempts: FlaggedAttempt[] }>('/admin/flagged')
    setFlagged(res.attempts)
  }, [])

  const reload = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      await Promise.all([loadSummary(), loadReports(), loadFlagged()])
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [loadSummary, loadReports, loadFlagged])

  useEffect(() => {
    void reload()
  }, [reload])

  async function resolve(report: AdminReport, status: 'resolved' | 'dismissed') {
    setActingId(report.id)
    try {
      await api(`/admin/reports/${report.id}`, { method: 'POST', body: { status } })
      toast(status === 'resolved' ? 'Shikoyat hal qilindi.' : 'Shikoyat rad etildi.', 'success')
      await Promise.all([loadSummary(), loadReports()])
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setActingId(null)
    }
  }

  if (!user?.is_admin) {
    return (
      <div className="flex min-h-full flex-col items-center justify-center gap-4 px-5 text-center">
        <span className="flex h-16 w-16 items-center justify-center rounded-3xl bg-violet/15 text-violet-soft">
          <IconShield className="h-8 w-8" />
        </span>
        <p className="text-sm text-mute">Bu bo‘lim faqat adminlar uchun.</p>
        <Button variant="soft" onClick={() => navigate({ name: 'home' })}>
          Bosh sahifa
        </Button>
      </div>
    )
  }

  return (
    <div className="px-4 pt-4 pb-8 md:px-5">
      <header className="mb-4 flex items-center gap-3">
        <button
          type="button"
          onClick={() => navigate({ name: 'profile' })}
          className="flex h-10 w-10 items-center justify-center rounded-2xl border border-white/10 bg-ink-800/70 text-mute transition hover:text-cream"
          aria-label="Orqaga"
        >
          <IconChevronLeft className="h-5 w-5" />
        </button>
        <div className="min-w-0 flex-1">
          <p className="kicker">Admin panel</p>
          <h1 className="font-display text-xl leading-tight text-cream">Moderatsiya</h1>
        </div>
        <button
          type="button"
          onClick={() => void reload()}
          className="flex h-10 w-10 items-center justify-center rounded-2xl border border-white/10 bg-ink-800/70 text-mute transition hover:text-cream"
          aria-label="Yangilash"
        >
          <IconRefresh className={`h-5 w-5 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </header>

      {error ? (
        <div className="mb-4">
          <ErrorBox message={error} />
        </div>
      ) : null}

      {summary ? (
        <div className="mb-4 grid grid-cols-3 gap-2">
          <StatTile label="Foydalanuvchi" value={summary.users} />
          <StatTile label="Faol crew" value={summary.active_crews} />
          <StatTile label="Bugungi urinish" value={summary.attempts_today} />
          <StatTile label="Ochiq shikoyat" value={summary.open_reports} tone={summary.open_reports > 0 ? 'coral' : undefined} />
          <StatTile label="Shubhali" value={summary.flagged_attempts} tone={summary.flagged_attempts > 0 ? 'amber' : undefined} />
          <StatTile label="Sana" value={summary.date.slice(5)} small />
        </div>
      ) : null}

      <div className="mb-3 grid grid-cols-2 rounded-2xl border border-white/8 bg-ink-850/70 p-1.5">
        <button
          type="button"
          onClick={() => setTab('reports')}
          className={`h-10 rounded-xl text-sm font-semibold transition ${
            tab === 'reports' ? 'bg-coral/20 text-coral' : 'text-mute hover:text-cream'
          }`}
        >
          Shikoyatlar{summary ? ` (${summary.open_reports})` : ''}
        </button>
        <button
          type="button"
          onClick={() => setTab('flagged')}
          className={`h-10 rounded-xl text-sm font-semibold transition ${
            tab === 'flagged' ? 'bg-amber/20 text-amber' : 'text-mute hover:text-cream'
          }`}
        >
          Shubhali{summary ? ` (${summary.flagged_attempts})` : ''}
        </button>
      </div>

      {tab === 'reports' ? (
        <>
          <div className="mb-3 flex gap-2">
            {(['open', 'all'] as ReportFilter[]).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                  filter === f
                    ? 'border-coral/40 bg-coral/15 text-coral'
                    : 'border-white/10 bg-ink-850/60 text-mute'
                }`}
              >
                {f === 'open' ? 'Ochiq' : 'Barchasi'}
              </button>
            ))}
          </div>

          {reports === null ? (
            <div className="flex justify-center py-8">
              <Spinner className="h-5 w-5" />
            </div>
          ) : reports.length === 0 ? (
            <Card className="p-6 text-center">
              <p className="text-sm text-mute">
                {filter === 'open' ? 'Ochiq shikoyatlar yo‘q. Ajoyib!' : 'Shikoyatlar topilmadi.'}
              </p>
            </Card>
          ) : (
            <div className="flex flex-col gap-2.5">
              {reports.map((r) => (
                <Card key={r.id} className="p-4">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <Chip
                      tone={
                        r.status === 'open' ? 'coral' : r.status === 'resolved' ? 'mint' : 'neutral'
                      }
                    >
                      <IconFlag className="h-3 w-3" />
                      {r.status === 'open' ? 'Ochiq' : r.status === 'resolved' ? 'Hal qilindi' : 'Rad etildi'}
                    </Chip>
                    <span className="text-[11px] text-mute">{formatTimeAgo(r.created_at)}</span>
                  </div>
                  <p className="text-sm font-semibold text-cream">
                    {r.target_type === 'crew' ? 'Crew' : 'Foydalanuvchi'}:{' '}
                    {r.target?.name ?? `#${r.target_id}`}
                  </p>
                  <p className="mt-1 text-[13px] leading-snug text-mute">«{r.reason}»</p>
                  <p className="mt-2 text-[11px] text-mute">
                    Shikoyatchi: {r.reporter.name} · ID {r.reporter.telegram_id}
                  </p>
                  {r.status === 'open' ? (
                    <div className="mt-3 flex gap-2">
                      <Button
                        variant="soft"
                        size="sm"
                        full
                        loading={actingId === r.id}
                        disabled={actingId === r.id}
                        onClick={() => void resolve(r, 'dismissed')}
                      >
                        Rad etish
                      </Button>
                      <Button
                        size="sm"
                        full
                        loading={actingId === r.id}
                        disabled={actingId === r.id}
                        onClick={() => void resolve(r, 'resolved')}
                      >
                        Hal qilindi
                      </Button>
                    </div>
                  ) : null}
                </Card>
              ))}
            </div>
          )}
        </>
      ) : flagged === null ? (
        <div className="flex justify-center py-8">
          <Spinner className="h-5 w-5" />
        </div>
      ) : flagged.length === 0 ? (
        <Card className="p-6 text-center">
          <p className="text-sm text-mute">Shubhali urinishlar yo‘q.</p>
        </Card>
      ) : (
        <div className="flex flex-col gap-2">
          {flagged.map((a) => (
            <Card key={a.attempt_id} className="border-amber/20 p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-cream">{a.user.name}</p>
                  <p className="text-[11px] text-mute">
                    ID {a.user.telegram_id} · {a.date} · {a.type === 'brain' ? 'Brain' : 'Social'}
                  </p>
                </div>
                <Chip tone="amber">{a.reason === 'too_fast' ? 'Juda tez' : (a.reason ?? 'shubhali')}</Chip>
              </div>
              <p className="mt-2 text-[12px] text-mute">
                Natija: <span className="font-semibold text-cream">{a.xp} XP</span> ·{' '}
                {a.finished_at ? formatTimeAgo(a.finished_at) : 'tugamagan'}
              </p>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}

function StatTile({
  label,
  value,
  tone,
  small = false,
}: {
  label: string
  value: number | string
  tone?: 'coral' | 'amber'
  small?: boolean
}) {
  const valueTone = tone === 'coral' ? 'text-coral' : tone === 'amber' ? 'text-amber' : 'text-cream'
  return (
    <div className="rounded-2xl border border-white/8 bg-ink-850/70 p-3">
      <p className="text-[10.5px] leading-tight text-mute">{label}</p>
      <p className={`mt-1 font-display ${small ? 'text-base' : 'text-xl'} ${valueTone}`}>{value}</p>
    </div>
  )
}
