import { useEffect, useRef, type ReactNode } from 'react'
import { useStore } from './state/store'
import { TabBar } from './components/TabBar'
import { ToastHost } from './components/ui'
import { BootError, BootSplash, Onboarding } from './screens/Onboarding'
import { Home } from './screens/Home'
import { CrewScreen } from './screens/CrewScreen'
import { BrainBattle } from './screens/BrainBattle'
import { SocialBattle } from './screens/SocialBattle'
import { ResultScreen } from './screens/ResultScreen'
import { Leaderboard } from './screens/Leaderboard'
import { Profile } from './screens/Profile'
import { Arena } from './screens/Arena'
import { World } from './screens/World'
import { UserProfile } from './screens/UserProfile'
import { Admin } from './screens/Admin'

const TAB_ROUTES = new Set(['home', 'arena', 'crew', 'leaderboard', 'profile', 'world', 'user'])

export default function App() {
  const { status, error, user, route, reboot } = useStore()
  const scrollRef = useRef<HTMLElement | null>(null)

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 })
  }, [route])

  let content: ReactNode
  let showTabs = false

  if (status === 'booting') {
    content = <BootSplash />
  } else if (status === 'error') {
    content = <BootError message={error || "Ulanishda xatolik yuz berdi."} onRetry={reboot} />
  } else if (!user) {
    content = <BootSplash />
  } else if (!user.onboarded) {
    content = <Onboarding />
  } else {
    showTabs = TAB_ROUTES.has(route.name)
    switch (route.name) {
      case 'home':
        content = <Home />
        break
      case 'arena':
        content = <Arena />
        break
      case 'world':
        content = <World />
        break
      case 'crew':
        content = <CrewScreen />
        break
      case 'leaderboard':
        content = <Leaderboard />
        break
      case 'profile':
        content = <Profile />
        break
      case 'user':
        content = <UserProfile userId={route.userId} />
        break
      case 'admin':
        content = <Admin />
        break
      case 'brain':
        content = <BrainBattle />
        break
      case 'social':
        content = <SocialBattle />
        break
      case 'result':
        content = <ResultScreen attemptId={route.attemptId} />
        break
      default:
        content = <Home />
    }
  }

  return (
    <div className="flex min-h-dvh justify-center bg-transparent md:items-center md:py-4">
      <div className="relative flex h-dvh w-full max-w-[480px] flex-col overflow-hidden bg-ink-900/70 md:h-[calc(100dvh-2rem)] md:max-h-[920px] md:rounded-[36px] md:border md:border-white/10 md:shadow-[0_30px_80px_-20px_rgba(0,0,0,0.7)]">
        <ToastHost />
        <main ref={scrollRef} className="no-scrollbar min-h-0 flex-1 overflow-y-auto">
          {content}
        </main>
        {showTabs ? <TabBar /> : null}
      </div>
    </div>
  )
}
