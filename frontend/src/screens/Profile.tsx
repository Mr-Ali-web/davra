import { useEffect, useState, type ReactNode } from 'react'
import { api, errorMessage } from '../lib/api'
import { haptic } from '../lib/telegram'
import { resetAnalytics, track } from '../lib/analytics'
import { formatNum, levelTitle, relativeDayLabel } from '../lib/format'
import { useStore } from '../state/store'
import type { HistoryItem, Profile } from '../types'
import {
  IconBolt,
  IconChevronRight,
  IconInfo,
  IconShield,
  IconTrash,
  IconUsers,
} from '../components/Icons'
import { Avatar, Button, Card, Chip, ErrorBox, ProgressBar, Sheet, Spinner } from '../components/ui'
import { AchievementGrid } from '../components/Achievements'
import { RulesSheet } from '../components/RulesSheet'

export function Profile() {
  const { user, config, today, setUser, navigate, refreshProfile, refreshToday, reboot, toast } = useStore()
  const [history, setHistory] = useState<HistoryItem[] | null>(null)
  const [historyError, setHistoryError] = useState('')

  const [rulesOpen, setRulesOpen] = useState(false)
  const [editOpen, setEditOpen] = useState(false)
  const [editName, setEditName] = useState(user?.name ?? '')
  const [editAvatar, setEditAvatar] = useState(user?.avatar ?? '')
  const [saving, setSaving] = useState(false)
  const [editError, setEditError] = useState('')

  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)

  async function loadHistory() {
    setHistoryError('')
    try {
      const res = await api<{ items: HistoryItem[] }>('/me/history')
      setHistory(res.items)
    } catch (err) {
      setHistoryError(errorMessage(err))
    }
  }

  useEffect(() => {
    track('profile_viewed')
    void refreshProfile().catch(() => undefined)
    void refreshToday().catch(() => undefined)
    void loadHistory()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (!user) return null

  const avatars = config?.avatars?.length ? config.avatars : [user.avatar]
  const xpToNext = Math.max(0, user.next_level_xp - user.total_xp)
  const levelPct = user.level_span > 0 ? user.level_xp / user.level_span : 0

  function openEdit() {
    setEditName(user!.name)
    setEditAvatar(user!.avatar)
    setEditError('')
    setEditOpen(true)
  }

  async function saveProfile() {
    const clean = editName.trim().replace(/\s+/g, ' ')
    if (clean.length < 2) {
      setEditError('Ism kamida 2 belgi bo‘lsin.')
      return
    }
    setSaving(true)
    setEditError('')
    try {
      const me = await api<Profile>('/me', {
        method: 'PATCH',
        body: { name: clean, avatar: editAvatar },
      })
      setUser(me)
      setEditOpen(false)
      haptic('success')
      toast('Profil yangilandi', 'success')
    } catch (err) {
      setEditError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  async function deleteAccount() {
    setDeleting(true)
    try {
      await api('/me', { method: 'DELETE' })
      track('account_deleted')
      resetAnalytics()
      setDeleteOpen(false)
      toast('Akkaunt o‘chirildi.', 'info')
      reboot()
    } catch (err) {
      toast(errorMessage(err), 'error')
      setDeleting(false)
    }
  }

  return (
    <div className="px-4 pt-5 pb-8 md:px-5">
      <header className="mb-4">
        <p className="kicker mb-1">Profil</p>
        <h1 className="font-display text-2xl leading-tight text-cream">Sizning maydoningiz</h1>
      </header>

      <Card className="mb-4 p-5">
        <div className="flex items-center gap-4">
          <Avatar emoji={user.avatar} seed={user.name} size="xl" />
          <div className="min-w-0 flex-1">
            <h2 className="truncate font-display text-xl leading-tight text-cream">{user.name}</h2>
            <p className="truncate text-xs text-mute">
              {user.username ? `@${user.username}` : `ID ${user.telegram_id}`}
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <Chip tone="lime">Lv {user.level}</Chip>
              <Chip tone="violet">{levelTitle(user.level)}</Chip>
            </div>
          </div>
          <button
            type="button"
            onClick={openEdit}
            className="shrink-0 rounded-xl border border-white/10 bg-ink-900 px-3 py-2 text-xs font-semibold text-cream transition hover:bg-ink-800"
          >
            Tahrirlash
          </button>
        </div>

        <div className="mt-5">
          <div className="mb-1.5 flex items-baseline justify-between">
            <span className="text-xs text-mute">Jami XP</span>
            <span className="font-display text-xl text-lime">{formatNum(user.total_xp)}</span>
          </div>
          <ProgressBar value={levelPct} />
          <div className="mt-1.5 flex justify-between text-[11px] text-mute">
            <span>
              Lv {user.level} · {formatNum(user.level_xp)}/{formatNum(user.level_span)}
            </span>
            <span>{formatNum(xpToNext)} XP keyingi darajaga</span>
          </div>
        </div>
      </Card>

      {user.stats ? (
        <Card className="mt-4 p-4">
          <h2 className="mb-3 font-display text-base text-cream">Statistika</h2>
          <div className="grid grid-cols-4 gap-2">
            <div className="rounded-2xl bg-ink-850/70 px-2 py-2.5 text-center">
              <p className="font-display text-base text-cream">{user.stats.battles_played}</p>
              <p className="text-[10px] text-mute">Bellashuv</p>
            </div>
            <div className="rounded-2xl bg-ink-850/70 px-2 py-2.5 text-center">
              <p className="font-display text-base text-cream">{user.stats.correct_answers}</p>
              <p className="text-[10px] text-mute">To‘g‘ri</p>
            </div>
            <div className="rounded-2xl border border-coral/20 bg-coral/10 px-2 py-2.5 text-center">
              <p className="font-display text-base text-lime">{user.stats.duels_won}</p>
              <p className="text-[10px] text-mute">Duel g‘alaba</p>
            </div>
            <div className="rounded-2xl bg-ink-850/70 px-2 py-2.5 text-center">
              <p className="font-display text-base text-cream">{user.stats.duels_played}</p>
              <p className="text-[10px] text-mute">Duel</p>
            </div>
          </div>
        </Card>
      ) : null}

      {user.achievements && user.achievements.length > 0 ? (
        <Card className="mt-4 p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-display text-base text-cream">Yutuqlar</h2>
            <span className="text-[11px] text-mute">
              {user.achievements.filter((a) => a.unlocked).length}/{user.achievements.length}
            </span>
          </div>
          <AchievementGrid achievements={user.achievements} />
        </Card>
      ) : null}

      <div className="mb-2 mt-5 flex items-center justify-between">
        <h2 className="font-display text-base text-cream">O‘yin tarixi</h2>
        <span className="text-[11px] text-mute">oxirgi 30 ta</span>
      </div>

      {historyError ? (
        <ErrorBox message={historyError} />
      ) : history === null ? (
        <div className="flex justify-center py-6">
          <Spinner className="h-5 w-5" />
        </div>
      ) : history.length === 0 ? (
        <Card className="p-5 text-center">
          <p className="text-sm text-mute">Hali o‘yin tarixi yo‘q. Bugun birinchi urinishni boshlang!</p>
          <Button size="sm" className="mt-3" onClick={() => navigate({ name: 'home' })}>
            O‘yinlarga o‘tish
          </Button>
        </Card>
      ) : (
        <div className="flex flex-col gap-2">
          {history.map((item) => {
            const isBrain = item.type === 'brain'
            return (
              <button
                key={item.attempt_id}
                type="button"
                onClick={() => navigate({ name: 'result', attemptId: item.attempt_id })}
                className="flex items-center gap-3 rounded-2xl border border-white/8 bg-ink-850/60 px-3.5 py-3 text-left transition hover:bg-ink-800 active:scale-[0.99]"
              >
                <span
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                    isBrain ? 'bg-violet/20 text-violet-soft' : 'bg-coral/20 text-coral'
                  }`}
                >
                  {isBrain ? <IconBolt className="h-5 w-5" /> : <IconUsers className="h-5 w-5" />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-cream">
                    {isBrain ? 'Brain Battle' : 'Social Battle'}
                  </p>
                  <p className="text-[11px] text-mute">
                    {today ? relativeDayLabel(item.date, today.date) : item.date}
                    {isBrain
                      ? ` · ${item.correct_count}/${item.total_questions} to‘g‘ri`
                      : item.pending
                        ? ' · natija 00:00 da'
                        : item.finished
                          ? ' · ochildi'
                          : ' · kutilmoqda'}
                  </p>
                </div>
                <span className={`font-display text-sm ${isBrain ? 'text-lime' : 'text-coral'}`}>
                  {isBrain ? `+${formatNum(item.xp)} XP` : item.pending ? '—' : `+${formatNum(item.xp)} XP`}
                </span>
                <IconChevronRight className="h-4 w-4 text-mute" />
              </button>
            )
          })}
        </div>
      )}

      <div className="mt-5 overflow-hidden rounded-2xl border border-white/8 bg-ink-850/60">
        <MenuRow icon={<IconInfo className="h-5 w-5" />} label="O‘yin qoidalari" onClick={() => setRulesOpen(true)} />
        {user.is_admin ? (
          <MenuRow
            icon={<IconShield className="h-5 w-5 text-violet-soft" />}
            label="Admin panel"
            onClick={() => navigate({ name: 'admin' })}
          />
        ) : null}
        <MenuRow
          icon={<IconTrash className="h-5 w-5 text-rose" />}
          label="Akkauntni o‘chirish"
          danger
          onClick={() => setDeleteOpen(true)}
        />
      </div>

      <p className="mt-6 text-center text-[11px] text-mute">
        DAVRA · v0.1.0 · Play together. Rise together. Rule your world.
      </p>

      <RulesSheet open={rulesOpen} onClose={() => setRulesOpen(false)} />

      <Sheet open={editOpen} onClose={() => setEditOpen(false)} title="Profilni tahrirlash">
        <label htmlFor="pf-name" className="kicker mb-2 block">
          Ism
        </label>
        <input
          id="pf-name"
          className="field"
          value={editName}
          maxLength={24}
          onChange={(e) => setEditName(e.target.value)}
        />
        <p className="kicker mt-4 mb-2">Avatar</p>
        <div className="grid grid-cols-6 gap-2">
          {avatars.map((emoji) => {
            const active = editAvatar === emoji
            return (
              <button
                key={emoji}
                type="button"
                onClick={() => setEditAvatar(emoji)}
                className={`flex aspect-square items-center justify-center rounded-2xl border text-2xl transition active:scale-95 ${
                  active
                    ? 'border-lime bg-lime/15 ring-2 ring-lime/30'
                    : 'border-white/8 bg-ink-900/70 hover:border-white/20'
                }`}
                aria-pressed={active}
                aria-label={`Avatar ${emoji}`}
              >
                {emoji}
              </button>
            )
          })}
        </div>
        {editError ? (
          <div className="mt-3">
            <ErrorBox message={editError} />
          </div>
        ) : null}
        <div className="mt-4 flex gap-2">
          <Button variant="soft" full onClick={() => setEditOpen(false)}>
            Bekor qilish
          </Button>
          <Button full loading={saving} onClick={saveProfile}>
            Saqlash
          </Button>
        </div>
      </Sheet>

      <Sheet open={deleteOpen} onClose={() => setDeleteOpen(false)} title="Akkauntni o‘chirish?">
        <p className="mb-4 text-sm leading-relaxed text-mute">
          Bu amalni ortga qaytarib bo‘lmaydi: profilingiz, XP natijalari va crew a’zoligi o‘chib ketadi.
          Agar crew’da yagona a’zo bo‘lsangiz, crew ham faolsizlanadi.
        </p>
        <div className="flex gap-2">
          <Button variant="soft" full onClick={() => setDeleteOpen(false)}>
            Bekor qilish
          </Button>
          <Button variant="danger" full loading={deleting} onClick={deleteAccount}>
            Ha, o‘chirish
          </Button>
        </div>
      </Sheet>
    </div>
  )
}

function MenuRow({
  icon,
  label,
  onClick,
  danger = false,
}: {
  icon: ReactNode
  label: string
  onClick: () => void
  danger?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center gap-3 border-b border-white/6 px-4 py-3.5 text-left text-sm transition last:border-b-0 hover:bg-ink-800"
    >
      {icon}
      <span className={`flex-1 font-medium ${danger ? 'text-rose' : 'text-cream'}`}>{label}</span>
      <IconChevronRight className="h-4 w-4 text-mute" />
    </button>
  )
}
