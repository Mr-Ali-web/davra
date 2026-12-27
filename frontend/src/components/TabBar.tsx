import { useStore } from '../state/store'
import type { Route } from '../types'
import { IconHome, IconTrophy, IconUser, IconUsers } from './Icons'

const TABS: { name: Route['name']; label: string; Icon: typeof IconHome }[] = [
  { name: 'home', label: 'Bosh sahifa', Icon: IconHome },
  { name: 'crew', label: 'Crew', Icon: IconUsers },
  { name: 'leaderboard', label: 'Reyting', Icon: IconTrophy },
  { name: 'profile', label: 'Profil', Icon: IconUser },
]

export function TabBar() {
  const { route, navigate } = useStore()
  return (
    <nav className="shrink-0 border-t border-white/8 bg-ink-900/90 px-2 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl">
      <div className="mx-auto grid max-w-[480px] grid-cols-4">
        {TABS.map(({ name, label, Icon }) => {
          const active = route.name === name
          return (
            <button
              key={name}
              type="button"
              onClick={() => navigate({ name } as Route)}
              className={`flex flex-col items-center gap-0.5 py-2.5 text-[10px] font-semibold transition ${
                active ? 'text-lime' : 'text-mute hover:text-cream'
              }`}
              aria-current={active ? 'page' : undefined}
            >
              <span
                className={`flex h-8 w-12 items-center justify-center rounded-2xl transition ${
                  active ? 'bg-lime/12' : ''
                }`}
              >
                <Icon className="h-[21px] w-[21px]" />
              </span>
              {label}
            </button>
          )
        })}
      </div>
    </nav>
  )
}
