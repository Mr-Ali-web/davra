import { useEffect, useMemo, useState } from 'react'
import { api, errorMessage } from '../lib/api'
import { copyText, haptic, shareUrl } from '../lib/telegram'
import { track } from '../lib/analytics'
import { formatNum, formatWeekRange } from '../lib/format'
import { useStore } from '../state/store'
import type { Crew } from '../types'
import {
  IconCheck,
  IconCopy,
  IconCrown,
  IconFlag,
  IconPlus,
  IconShare,
  IconUsers,
} from '../components/Icons'
import { Avatar, Button, Card, Chip, ErrorBox, Sheet, Spinner } from '../components/ui'

export function CrewScreen() {
  const {
    user,
    crew,
    config,
    pendingInvite,
    clearPendingInvite,
    setCrew,
    navigate,
    refreshCrew,
    refreshAll,
    toast,
  } = useStore()

  const [name, setName] = useState('')
  const [code, setCode] = useState(pendingInvite ?? '')
  const [creating, setCreating] = useState(false)
  const [joining, setJoining] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  const [reportOpen, setReportOpen] = useState(false)
  const [reportReason, setReportReason] = useState('')
  const [reporting, setReporting] = useState(false)

  const [leaveOpen, setLeaveOpen] = useState(false)
  const [leaving, setLeaving] = useState(false)

  useEffect(() => {
    setCode((prev) => (prev ? prev : pendingInvite ?? ''))
  }, [pendingInvite])

  useEffect(() => {
    let cancelled = false
    void refreshCrew()
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [refreshCrew])

  const inviteLink = useMemo(() => {
    if (!crew) return ''
    if (crew.invite_link) return crew.invite_link
    if (config?.bot_username) return `https://t.me/${config.bot_username}?startapp=${crew.invite_code}`
    return ''
  }, [crew, config])

  useEffect(() => {
    if (!crew || !inviteLink || !loading) return
    if (!user?.crew || user.crew.id !== crew.id) {
      void refreshAll().catch(() => undefined)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [crew?.id, inviteLink, loading])

  async function handleCreate() {
    const clean = name.trim().replace(/\s+/g, ' ')
    if (clean.length < 3) {
      setError('Crew nomi kamida 3 belgi bo‘lsin.')
      return
    }
    setCreating(true)
    setError('')
    try {
      const res = await api<{ crew: Crew }>('/crews', { method: 'POST', body: { name: clean } })
      setCrew(res.crew)
      setName('')
      haptic('success')
      track('crew_created', { crew_id: res.crew.id })
      toast('Crew tuzildi! Endi do‘stlarni taklif qiling.', 'success')
      void refreshAll().catch(() => undefined)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setCreating(false)
    }
  }

  async function handleJoin() {
    const clean = code.trim().toUpperCase()
    if (clean.length < 4) {
      setError('Taklif kodini to‘liq kiriting.')
      return
    }
    setJoining(true)
    setError('')
    try {
      const res = await api<{ crew: Crew; joined: boolean }>('/crews/join', {
        method: 'POST',
        body: { invite_code: clean },
      })
      setCrew(res.crew)
      clearPendingInvite()
      setCode('')
      haptic('success')
      if (res.joined) {
        track('crew_joined', { crew_id: res.crew.id, via: 'code' })
        toast(`«${res.crew.name}» jamoasiga qo‘shildingiz!`, 'success')
      } else {
        toast(`Siz allaqachon «${res.crew.name}» a’zosiz.`, 'info')
      }
      void refreshAll().catch(() => undefined)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setJoining(false)
    }
  }

  async function handleCopy() {
    if (!crew) return
    const ok = await copyText(crew.invite_code)
    if (ok) {
      haptic('light')
      toast('Kod nusxalandi', 'success')
    } else {
      toast('Nusxalab bo‘lmadi — kodni qo‘lda tanlang.', 'error')
    }
  }

  function handleShare() {
    if (!crew || !inviteLink) {
      toast('Taklif havolasi hali sozlanmagan — kodni ulashing.', 'info')
      return
    }
    const text = `DAVRA'da «${crew.name}» jamoasiga qo‘shil! Kod: ${crew.invite_code}`
    shareUrl(inviteLink, text)
    track('invite_shared', { from: 'crew' })
  }

  async function handleReport() {
    if (!crew) return
    const reason = reportReason.trim()
    if (reason.length < 3) {
      toast('Sababni qisqacha yozing.', 'error')
      return
    }
    setReporting(true)
    try {
      await api('/reports', {
        method: 'POST',
        body: { target_type: 'crew', target_id: crew.id, reason },
      })
      track('report_sent', { target_type: 'crew' })
      setReportOpen(false)
      setReportReason('')
      toast('Shikoyat yuborildi. Admin tez orada ko‘rib chiqadi.', 'success')
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setReporting(false)
    }
  }

  async function handleLeave() {
    setLeaving(true)
    try {
      await api('/crews/leave', { method: 'POST' })
      setCrew(null)
      setLeaveOpen(false)
      haptic('warning')
      toast('Crew’dan chiqdingiz.', 'info')
      void refreshAll().catch(() => undefined)
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setLeaving(false)
    }
  }

  if (loading && !crew) {
    return (
      <div className="flex min-h-full items-center justify-center gap-3 px-5">
        <Spinner className="h-6 w-6" />
        <span className="text-sm text-mute">Crew yuklanmoqda…</span>
      </div>
    )
  }

  if (!crew) {
    return (
      <div className="px-4 pt-5 pb-8 md:px-5">
        <header className="mb-4">
          <p className="kicker mb-1">Crew</p>
          <h1 className="font-display text-2xl text-cream">Jamoa tuzing yoki qo‘shiling</h1>
          <p className="mt-1.5 text-[13px] leading-snug text-mute">
            Crew — 3–10 kishilik jamoa. Har kuni eng yaxshi 5 a’zo XPsi haftalik reytingga qo‘shiladi.
          </p>
        </header>

        {pendingInvite ? (
          <Card className="mb-3 border-lime/30 bg-lime/8 p-4">
            <p className="text-sm font-semibold text-cream">Sizga taklif keldi</p>
            <p className="mt-0.5 text-xs text-mute">
              Kod: <span className="font-mono font-semibold text-lime">{pendingInvite}</span> — quyida
              «Qo‘shilish» tugmasini bosing.
            </p>
          </Card>
        ) : null}

        {error ? (
          <div className="mb-3">
            <ErrorBox message={error} />
          </div>
        ) : null}

        <Card className="mb-3 p-4">
          <div className="mb-3 flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet/20 text-violet-soft">
              <IconPlus className="h-[18px] w-[18px]" />
            </span>
            <h2 className="font-display text-[15px] text-cream">Yangi crew tuzish</h2>
          </div>
          <label htmlFor="crew-name" className="sr-only">
            Crew nomi
          </label>
          <input
            id="crew-name"
            className="field"
            placeholder="Masalan: Chaqmoq"
            value={name}
            maxLength={24}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void handleCreate()
            }}
          />
          <Button className="mt-3" full loading={creating} disabled={name.trim().length < 3} onClick={handleCreate}>
            Crew tuzish
          </Button>
          <p className="mt-2 text-[11px] leading-snug text-mute">
            3–24 belgi. Haqoratli yoki chalg‘ituvchi nomlar rad etiladi.
          </p>
        </Card>

        <div className="my-4 flex items-center gap-3">
          <span className="h-px flex-1 bg-white/8" />
          <span className="text-[11px] font-semibold uppercase tracking-wider text-mute">yoki</span>
          <span className="h-px flex-1 bg-white/8" />
        </div>

        <Card className="border-coral/20 p-4">
          <div className="mb-3 flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-coral/20 text-coral">
              <IconUsers className="h-[18px] w-[18px]" />
            </span>
            <h2 className="font-display text-[15px] text-cream">Taklif kodi bilan qo‘shilish</h2>
          </div>
          <label htmlFor="crew-code" className="sr-only">
            Taklif kodi
          </label>
          <input
            id="crew-code"
            className="field font-mono uppercase tracking-widest"
            placeholder="KOD1234"
            value={code}
            maxLength={12}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void handleJoin()
            }}
          />
          <Button
            variant="coral"
            className="mt-3"
            full
            loading={joining}
            disabled={code.trim().length < 4}
            onClick={handleJoin}
          >
            Qo‘shilish
          </Button>
        </Card>

        <p className="mt-4 text-center text-[11px] leading-snug text-mute">
          Jamoa almashsangiz, shu paytgacha to‘plangan XP eski jamoada qoladi.
        </p>
      </div>
    )
  }

  const members = crew.members
  const counted = members.filter((m) => m.counted_today).length

  return (
    <div className="px-4 pt-5 pb-8 md:px-5">
      <section className="relative mb-4 overflow-hidden rounded-3xl border border-violet/25 bg-gradient-to-br from-violet/35 via-ink-800 to-ink-850 p-5">
        <div className="pointer-events-none absolute -right-10 -top-14 h-40 w-40 rounded-full bg-violet/40 blur-3xl" />
        <div className="relative">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="kicker text-violet-soft">Sizning crew</span>
            <Chip tone="violet">
              <IconCrown className="h-3 w-3" /> #{crew.weekly.rank ?? '—'} reyting
            </Chip>
          </div>
          <h1 className="truncate font-display text-3xl leading-tight text-cream">{crew.name}</h1>
          <p className="mt-1 text-xs text-mute">
            {formatWeekRange(crew.weekly.week_start, crew.weekly.week_end)} · {crew.member_count}/
            {crew.max_members} a’zo
          </p>
          <div className="mt-4 grid grid-cols-3 gap-2">
            <div className="rounded-2xl bg-ink-950/35 p-3">
              <p className="text-[11px] text-mute">Haftalik XP</p>
              <p className="font-display text-lg text-lime">{formatNum(crew.weekly.xp)}</p>
            </div>
            <div className="rounded-2xl bg-ink-950/35 p-3">
              <p className="text-[11px] text-mute">Bugun</p>
              <p className="font-display text-lg text-cream">{formatNum(crew.today_xp)}</p>
            </div>
            <div className="rounded-2xl bg-ink-950/35 p-3">
              <p className="text-[11px] text-mute">Kunlar</p>
              <p className="font-display text-lg text-cream">{crew.weekly.days_participated}</p>
            </div>
          </div>
          <Button
            variant="soft"
            size="sm"
            full
            className="mt-3"
            onClick={() => navigate({ name: 'leaderboard' })}
          >
            Haftalik reyting
          </Button>
        </div>
      </section>

      <Card className="mb-4 border-lime/20 p-4">
        <p className="kicker mb-2">Taklif kodi</p>
        <div className="flex items-center gap-2">
          <div className="flex flex-1 items-center justify-center rounded-2xl border border-white/10 bg-ink-950/50 py-3 font-mono text-2xl font-bold tracking-[0.25em] text-lime">
            {crew.invite_code}
          </div>
          <button
            type="button"
            onClick={handleCopy}
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-white/10 bg-ink-900 text-cream transition hover:bg-ink-800 active:scale-95"
            aria-label="Kodni nusxalash"
          >
            <IconCopy className="h-5 w-5" />
          </button>
        </div>
        <Button variant="primary" size="md" full className="mt-3" onClick={handleShare}>
          <IconShare className="h-4 w-4" />
          Do‘stni taklif qilish
        </Button>
        <p className="mt-2 text-[11px] leading-snug text-mute">
          Do‘stingiz havolani ochsa yoki kodni kiritsa, to‘g‘ridan-to‘g‘ri sizning crew’ingizga qo‘shiladi.
        </p>
      </Card>

      <div className="mb-2 flex items-center justify-between">
        <h2 className="font-display text-base text-cream">A’zolar</h2>
        <span className="text-[11px] text-mute">
          Bugun hisobda: {counted}/{Math.min(5, members.length)}
        </span>
      </div>
      <div className="flex flex-col gap-2">
        {members.map((m) => {
          const isMe = user?.id === m.user_id
          return (
            <div
              key={m.user_id}
              className={`flex items-center gap-3 rounded-2xl border px-3.5 py-3 ${
                isMe ? 'border-lime/25 bg-lime/6' : 'border-white/8 bg-ink-850/60'
              }`}
            >
              <Avatar emoji={m.avatar} seed={m.name} size="sm" />
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 truncate text-sm font-semibold text-cream">
                  {m.role === 'owner' ? <IconCrown className="h-3.5 w-3.5 shrink-0 text-amber" /> : null}
                  <span className="truncate">{m.name}</span>
                  {isMe ? <span className="text-[11px] font-normal text-lime">(Siz)</span> : null}
                </p>
                <p className="text-[11px] text-mute">Haftalik {formatNum(m.week_xp)} XP</p>
              </div>
              <div className="text-right">
                <p className="font-display text-sm text-cream">{formatNum(m.today_xp)} XP</p>
                <span
                  className={`inline-flex items-center gap-1 text-[10px] font-semibold ${
                    m.counted_today ? 'text-mint' : 'text-mute'
                  }`}
                >
                  {m.counted_today ? <IconCheck className="h-3 w-3" /> : null}
                  {m.counted_today ? 'hisobda' : 'top-5 dan tashqari'}
                </span>
              </div>
            </div>
          )
        })}
      </div>
      <p className="mt-2.5 text-[11px] leading-snug text-mute">
        Kunlik hisobda faqat eng ko‘p XP yig‘gan 5 a’zo hisobga olinadi (bugun {counted} kishi hisobda).
      </p>

      <div className="mt-5 flex flex-col gap-2">
        <Button variant="ghost" size="sm" full onClick={() => setReportOpen(true)}>
          <IconFlag className="h-4 w-4" />
          Crew nomi yoki xatti-harakati haqida shikoyat
        </Button>
        <Button variant="danger" size="sm" full onClick={() => setLeaveOpen(true)}>
          Crew’dan chiqish
        </Button>
      </div>

      <Sheet open={reportOpen} onClose={() => setReportOpen(false)} title="Shikoyat yuborish">
        <p className="mb-3 text-sm leading-snug text-mute">
          «{crew.name}» crew’i haqida admin panelga xabar yuborasiz. Sababni qisqacha yozing:
        </p>
        <textarea
          className="field min-h-[96px] resize-none"
          placeholder="Masalan: haqoratli nom yoki spam"
          value={reportReason}
          maxLength={300}
          onChange={(e) => setReportReason(e.target.value)}
        />
        <div className="mt-3 flex gap-2">
          <Button variant="soft" full onClick={() => setReportOpen(false)}>
            Bekor qilish
          </Button>
          <Button variant="danger" full loading={reporting} onClick={handleReport}>
            Yuborish
          </Button>
        </div>
      </Sheet>

      <Sheet open={leaveOpen} onClose={() => setLeaveOpen(false)} title="Crew’dan chiqish?">
        <p className="mb-4 text-sm leading-relaxed text-mute">
          Chiqsangiz, shu jamoada to‘plagan haftalik XPingiz eski jamoada qoladi.{' '}
          {crew.owner_id === user?.id ? 'Siz egasiz — boshqa a’zo bo‘lsa, egalik unga o‘tadi.' : ''}
        </p>
        <div className="flex gap-2">
          <Button variant="soft" full onClick={() => setLeaveOpen(false)}>
            Qolish
          </Button>
          <Button variant="danger" full loading={leaving} onClick={handleLeave}>
            Chiqish
          </Button>
        </div>
      </Sheet>
    </div>
  )
}
