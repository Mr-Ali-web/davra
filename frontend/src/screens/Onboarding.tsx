import { useState } from 'react'
import { api, errorMessage } from '../lib/api'
import { haptic } from '../lib/telegram'
import { track } from '../lib/analytics'
import { useStore } from '../state/store'
import type { Profile } from '../types'
import { IconBolt, IconCheck, IconLock, IconUsers } from '../components/Icons'
import { Button, Chip, ErrorBox, Logo, Spinner } from '../components/ui'

const PILLARS = [
  { Icon: IconBolt, tone: 'text-violet-soft bg-violet/15', text: 'Kunlik Brain Battle — 5 savolga 15 soniya' },
  { Icon: IconUsers, tone: 'text-coral bg-coral/15', text: "Crew'ingiz bilan Social Battle" },
  { Icon: IconLock, tone: 'text-lime bg-lime/12', text: 'Haftalik reyting va XP → Level' },
]

export function Onboarding() {
  const { config, user, setUser, refreshAll, toast } = useStore()
  const avatars = config?.avatars?.length ? config.avatars : ['🎮']
  const [name, setName] = useState(user?.name && !user.name.startsWith('Mehmon') ? user.name : '')
  const [avatar, setAvatar] = useState(user?.avatar || avatars[0])
  const [agreed, setAgreed] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const cleanName = name.trim().replace(/\s+/g, ' ')
  const nameOk = cleanName.length >= 2 && cleanName.length <= 24
  const canSubmit = nameOk && agreed && !saving

  async function submit() {
    if (!canSubmit) return
    setSaving(true)
    setError('')
    try {
      const me = await api<Profile>('/me', {
        method: 'PATCH',
        body: { name: cleanName, avatar, onboarded: true },
      })
      setUser(me)
      track('onboarding_completed', { avatar })
      haptic('success')
      try {
        await refreshAll()
      } catch {
        /* home will retry on mount */
      }
      toast(`Xush kelibsiz, ${me.name}!`, 'success')
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="flex min-h-full flex-col px-5 pt-8 pb-8">
      <div className="mb-6 flex flex-col items-center text-center">
        <Logo className="text-3xl" />
        <p className="mt-2 font-display text-lg leading-snug text-cream">
          O‘yna. O‘s. <span className="text-lime">Davlatingni boshqar.</span>
        </p>
        <p className="mt-1.5 text-sm text-mute">
          Jamoaviy social gaming arengasi — har kuni 2 daqiqa, har hafta yangi cho‘qqi.
        </p>
      </div>

      <div className="card flex flex-col gap-5 p-5">
        <div>
          <label htmlFor="ob-name" className="kicker mb-2 block">
            Sizni qanday chaqiramiz?
          </label>
          <input
            id="ob-name"
            className="field"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ismingiz yoki taxallus"
            maxLength={24}
            autoComplete="nickname"
            autoFocus
          />
          {name.length > 0 && !nameOk ? (
            <p className="mt-1.5 text-xs text-amber">Ism 2 dan 24 belgi orasida bo‘lsin.</p>
          ) : null}
        </div>

        <div>
          <span className="kicker mb-2 block">Avataringiz</span>
          <div className="grid grid-cols-6 gap-2">
            {avatars.map((emoji) => {
              const active = avatar === emoji
              return (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => {
                    setAvatar(emoji)
                    haptic('light')
                  }}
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
        </div>

        <div className="flex flex-col gap-2.5">
          {PILLARS.map(({ Icon, tone, text }) => (
            <div key={text} className="flex items-center gap-3">
              <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${tone}`}>
                <Icon className="h-[18px] w-[18px]" />
              </span>
              <span className="text-[13.5px] leading-snug text-cream/90">{text}</span>
            </div>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setAgreed((v) => !v)}
          className="flex items-start gap-3 rounded-2xl border border-white/8 bg-ink-900/60 p-3 text-left"
          aria-pressed={agreed}
        >
          <span
            className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition ${
              agreed ? 'border-lime bg-lime text-ink-950' : 'border-white/25 bg-transparent'
            }`}
          >
            {agreed ? <IconCheck className="h-3.5 w-3.5" /> : null}
          </span>
          <span className="text-[13px] leading-snug text-mute">
            Men <span className="text-cream">DAVRA</span> qoidalariga rioya qilaman: halol o‘ynayman,
            boshqalarni hurmat qilaman va jamoada faol bo‘laman.
          </span>
        </button>

        {error ? <ErrorBox message={error} /> : null}

        <Button size="lg" full disabled={!canSubmit} loading={saving} onClick={submit}>
          {saving ? <Spinner className="h-4 w-4" /> : null}
          DAVRA&apos;ga kirish
        </Button>
      </div>

      <div className="mt-5 flex justify-center">
        <Chip tone="neutral">Play together. Rise together. Rule your world.</Chip>
      </div>
    </div>
  )
}

export function BootSplash() {
  return (
    <div className="flex min-h-full flex-col items-center justify-center gap-4">
      <Logo className="text-3xl animate-pop" />
      <Spinner className="h-6 w-6" />
    </div>
  )
}

export function BootError({
  message,
  onRetry,
  onAlternative,
}: {
  message: string
  onRetry: () => void
  onAlternative?: { label: string; onClick: () => void }
}) {
  return (
    <div className="flex min-h-full flex-col items-center justify-center gap-4 px-6 text-center">
      <Logo className="text-3xl" />
      <ErrorBox message={message} />
      <div className="flex flex-wrap justify-center gap-2">
        <Button onClick={onRetry}>Qayta urinish</Button>
        {onAlternative ? (
          <Button variant="soft" onClick={onAlternative.onClick}>
            {onAlternative.label}
          </Button>
        ) : null}
      </div>
    </div>
  )
}
