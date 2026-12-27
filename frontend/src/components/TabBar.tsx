import { useStore } from '../state/store'
import type { Route } from '../types'
import { IconHome, IconSwords, IconTrophy, IconUser, IconUsers } from './Icons'

const TABS: { name: Route['name']; label: string; Icon: typeof IconHome; match: Route['name'][] }[] = [
  { name: 'home', label: 'Asosiy', Icon: IconHome, match: ['home'] },
  { name: 'arena', label: 'Arena', Icon: IconSwords, match: ['arena'] },
  { name: 'crew', label: 'Crew', Icon: IconUsers, match: ['crew'] },
  { name: 'leaderboard', label: 'Reyting', Icon: IconTrophy, match: ['leaderboard', 'world'] },
  { name: 'profile', label: 'Profil', Icon: IconUser, match: ['profile'] },
]

export function TabBar() {
  const { route, navigate } = useStore()
  return (
    <nav className="shrink-0 border-t border-white/8 bg-ink-900/92 px-2 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl">
      <div className="mx-auto grid max-w-[480px] grid-cols-5">
        {TABS.map(({ name, label, Icon, match }) => {
          const active = match.includes(route.name)
          return (
            <button
              key={name}
              type="button"
              onClick={() => navigate({ name } as Route)}
              className={`relative flex flex-col items-center gap-0.5 py-2.5 text-[10px] font-semibold transition ${
                active ? 'text-lime' : 'text-mute hover:text-cream'
              }`}
              aria-current={active ? 'page' : undefined}
            >
              <span
                className={`flex h-8 w-11 items-center justify-center rounded-2xl transition ${
                  active ? 'bg-lime/14 shadow-[0_0_18px_-4px_rgba(200,255,61,0.55)]' : ''
                }`}
              >
                <Icon className="h-[20px] w-[20px]" />
              </span>
              {label}
            </button>
          )
        })}
      </div>
    </nav>
  )
}
