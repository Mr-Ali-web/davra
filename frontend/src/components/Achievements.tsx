import type { Achievement } from '../types'
import {
  IconBolt,
  IconCrown,
  IconFire,
  IconFlag,
  IconStar,
  IconSwords,
  IconTarget,
  IconUsers,
} from './Icons'

const ICONS: Record<string, typeof IconFlag> = {
  flag: IconFlag,
  target: IconTarget,
  brain: IconBolt,
  swords: IconSwords,
  crown: IconCrown,
  users: IconUsers,
  flame: IconFire,
  star: IconStar,
}

export function AchievementIcon({ icon, className = 'h-5 w-5' }: { icon: string; className?: string }) {
  const Icon = ICONS[icon] ?? IconStar
  return <Icon className={className} />
}

export function AchievementGrid({ achievements }: { achievements: Achievement[] }) {
  return (
    <div className="grid grid-cols-4 gap-2.5">
      {achievements.map((item) => (
        <div
          key={item.key}
          title={`${item.title} — ${item.description}`}
          className={`relative flex flex-col items-center gap-1.5 rounded-2xl border px-1.5 py-3 text-center ${
            item.unlocked
              ? 'border-lime/30 bg-gradient-to-b from-lime/15 to-ink-850/80'
              : 'border-white/8 bg-ink-850/50 opacity-60'
          }`}
        >
          <span
            className={`flex h-9 w-9 items-center justify-center rounded-xl ${
              item.unlocked ? 'bg-lime/20 text-lime' : 'bg-white/6 text-mute'
            }`}
          >
            <AchievementIcon icon={item.icon} />
          </span>
          <span className="text-[10px] font-semibold leading-tight text-cream">{item.title}</span>
          {!item.unlocked && item.target > 1 ? (
            <span className="text-[9px] text-mute">
              {item.progress}/{item.target}
            </span>
          ) : null}
        </div>
      ))}
    </div>
  )
}
