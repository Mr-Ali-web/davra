import { useEffect, useState } from 'react'
import { api, errorMessage } from '../lib/api'
import { formatNum, levelTitle } from '../lib/format'
import { useStore } from '../state/store'
import type { PublicProfile } from '../types'
import { IconChevronLeft, IconSwords, IconUsers } from '../components/Icons'
import { AchievementGrid } from '../components/Achievements'
import { Avatar, Card, Chip, ErrorBox, ProgressBar, Spinner } from '../components/ui'

export function UserProfile({ userId }: { userId: number }) {
  const { navigate } = useStore()
  const [profile, setProfile] = useState<PublicProfile | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let alive = true
    setLoading(true)
    setError('')
    api<PublicProfile>(`/api/users/${userId}`)
      .then((res) => {
        if (alive) setProfile(res)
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
  }, [userId])

  const pct = profile && profile.level_span > 0 ? profile.level_xp / profile.level_span : 0

  return (
    <div className="px-4 pt-5 pb-6 md:px-5">
      <header className="mb-4 flex items-center gap-3">
        <button
          type="button"
          onClick={() => navigate({ name: 'arena' })}
          aria-label="Orqaga"
          className="flex h-10 w-10 items-center justify-center rounded-2xl border border-white/10 bg-ink-850/70 text-cream"
        >
          <IconChevronLeft className="h-5 w-5" />
        </button>
        <div className="min-w-0 flex-1">
          <p className="kicker text-violet-soft">O&apos;yinchi profili</p>
          <h1 className="truncate font-display text-xl leading-tight text-cream">
            {profile ? profile.name : 'Profil'}
          </h1>
        </div>
      </header>

      {error ? (
        <ErrorBox message={error} />
      ) : loading && !profile ? (
        <div className="flex justify-center py-10">
          <Spinner className="h-6 w-6" />
        </div>
      ) : profile ? (
        <>
          <Card className="mb-4 overflow-hidden border-violet/25 bg-gradient-to-br from-violet/25 via-ink-800 to-ink-850 p-5">
            <div className="flex items-center gap-4">
              <Avatar emoji={profile.avatar} seed={profile.name} size="lg" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-display text-xl leading-tight text-cream">{profile.name}</p>
                {profile.username ? <p className="text-xs text-mute">@{profile.username}</p> : null}
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <Chip tone="lime">Lv {profile.level}</Chip>
                  <Chip tone="violet">{levelTitle(profile.level)}</Chip>
                </div>
              </div>
            </div>
            <div className="mt-4">
              <div className="mb-1 flex items-center justify-between text-xs">
                <span className="text-mute">Jami XP</span>
                <span className="font-display text-lime">{formatNum(profile.total_xp)}</span>
              </div>
              <ProgressBar value={pct} />
              <p className="mt-1 text-[11px] text-mute">
                {formatNum(profile.level_xp)} / {formatNum(profile.level_span)} · keyingi daraja {formatNum(profile.next_level_xp)} XP
              </p>
            </div>
            {profile.crew ? (
              <div className="mt-3 flex items-center gap-2 rounded-xl bg-ink-950/40 px-3 py-2 text-xs text-cream">
                <IconUsers className="h-4 w-4 text-violet-soft" />
                <span className="truncate">{profile.crew.name}</span>
              </div>
            ) : null}
          </Card>

          <Card className="mb-4 p-4">
            <h2 className="mb-3 font-display text-base text-cream">Statistika</h2>
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-2xl bg-ink-850/70 px-2 py-3 text-center">
                <p className="font-display text-lg text-cream">{profile.stats.battles_played}</p>
                <p className="text-[10px] text-mute">Bellashuv</p>
              </div>
              <div className="rounded-2xl bg-ink-850/70 px-2 py-3 text-center">
                <p className="font-display text-lg text-cream">{profile.stats.correct_answers}</p>
                <p className="text-[10px] text-mute">To&apos;g&apos;ri javob</p>
              </div>
              <div className="rounded-2xl bg-ink-850/70 px-2 py-3 text-center">
                <p className="font-display text-lg text-cream">{profile.stats.active_days}</p>
                <p className="text-[10px] text-mute">Faol kun</p>
              </div>
              <div className="col-span-3 flex items-center justify-between rounded-2xl border border-coral/20 bg-coral/10 px-3.5 py-2.5">
                <span className="flex items-center gap-2 text-xs font-semibold text-cream">
                  <IconSwords className="h-4 w-4 text-coral" /> Duellar
                </span>
                <span className="text-xs text-mute">
                  <span className="font-semibold text-lime">{profile.stats.duels_won}</span> g&apos;alaba ·{' '}
                  <span className="font-semibold text-cream">{profile.stats.duels_drawn}</span> durang ·{' '}
                  <span className="font-semibold text-rose">{profile.stats.duels_lost}</span> mag&apos;lubiyat
                </span>
              </div>
            </div>
          </Card>

          <Card className="p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-display text-base text-cream">Yutuqlar</h2>
              <span className="text-[11px] text-mute">
                {profile.achievements.filter((a) => a.unlocked).length}/{profile.achievements.length}
              </span>
            </div>
            <AchievementGrid achievements={profile.achievements} />
          </Card>
        </>
      ) : null}
    </div>
  )
}
