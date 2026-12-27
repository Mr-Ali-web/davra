import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { api, errorMessage, setToken } from '../lib/api'
import { identifyUser, initAnalytics, resetAnalytics, track } from '../lib/analytics'
import { getInitData, getStartParam, initTelegram } from '../lib/telegram'
import type { AppConfig, AuthResponse, Crew, Profile, Route, TodayData } from '../types'

export type ToastTone = 'info' | 'success' | 'error'

export interface Toast {
  id: number
  message: string
  tone: ToastTone
}

type Status = 'booting' | 'ready' | 'error'

interface StoreValue {
  config: AppConfig | null
  user: Profile | null
  crew: Crew | null
  today: TodayData | null
  status: Status
  error: string
  route: Route
  pendingInvite: string | null
  toasts: Toast[]
  navigate: (route: Route) => void
  setUser: (user: Profile | null) => void
  setCrew: (crew: Crew | null) => void
  setToday: (today: TodayData | null) => void
  refreshProfile: () => Promise<void>
  refreshCrew: () => Promise<void>
  refreshToday: () => Promise<void>
  refreshAll: () => Promise<void>
  clearPendingInvite: () => void
  reboot: () => void
  toast: (message: string, tone?: ToastTone) => void
}

const StoreContext = createContext<StoreValue | null>(null)

const DEV_ID_KEY = 'davra_dev_id'
const INVITE_RE = /^[A-Za-z0-9]{6,12}$/

function readStored(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function writeStored(key: string, value: string): void {
  try {
    localStorage.setItem(key, value)
  } catch {
    /* storage can be unavailable inside embedded webviews */
  }
}

async function authenticate(config: AppConfig): Promise<AuthResponse> {
  const initData = getInitData()
  if (initData) {
    return api<AuthResponse>('/auth/telegram', {
      method: 'POST',
      auth: false,
      body: { init_data: initData },
    })
  }
  if (!config.dev_auth) {
    throw new Error("DAVRA'ni Telegram ichida oching.")
  }
  const params = new URLSearchParams(window.location.search)
  const devIdParam = params.get('dev_id')
  if (devIdParam) writeStored(DEV_ID_KEY, devIdParam)
  const devId = Number(devIdParam || readStored(DEV_ID_KEY) || '1') || 1
  const devName = params.get('dev_name') || `Mehmon ${devId}`
  return api<AuthResponse>('/auth/telegram', {
    method: 'POST',
    auth: false,
    body: { dev_user: { id: devId, name: devName } },
  })
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<AppConfig | null>(null)
  const [user, setUser] = useState<Profile | null>(null)
  const [crew, setCrew] = useState<Crew | null>(null)
  const [today, setToday] = useState<TodayData | null>(null)
  const [status, setStatus] = useState<Status>('booting')
  const [error, setError] = useState('')
  const [route, setRoute] = useState<Route>({ name: 'home' })
  const [pendingInvite, setPendingInvite] = useState<string | null>(null)
  const [toasts, setToasts] = useState<Toast[]>([])
  const [bootNonce, setBootNonce] = useState(0)
  const toastId = useRef(0)

  const toast = useCallback((message: string, tone: ToastTone = 'info') => {
    const id = (toastId.current += 1)
    setToasts((prev) => [...prev.slice(-2), { id, message, tone }])
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id))
    }, 3200)
  }, [])

  const refreshProfile = useCallback(async () => {
    const me = await api<Profile>('/me')
    setUser(me)
  }, [])

  const refreshCrew = useCallback(async () => {
    const res = await api<{ crew: Crew | null }>('/crews/me')
    setCrew(res.crew)
  }, [])

  const refreshToday = useCallback(async () => {
    const data = await api<TodayData>('/challenges/today')
    setToday(data)
  }, [])

  const refreshAll = useCallback(async () => {
    await Promise.all([refreshProfile(), refreshCrew(), refreshToday()])
  }, [refreshProfile, refreshCrew, refreshToday])

  const navigate = useCallback((next: Route) => {
    setRoute(next)
  }, [])

  const clearPendingInvite = useCallback(() => setPendingInvite(null), [])

  const reboot = useCallback(() => {
    setStatus('booting')
    setError('')
    setUser(null)
    setCrew(null)
    setToday(null)
    setRoute({ name: 'home' })
    setBootNonce((n) => n + 1)
  }, [])

  useEffect(() => {
    let cancelled = false
    async function boot() {
      try {
        initTelegram()
        initAnalytics()
        const cfg = await api<AppConfig>('/app/config', { auth: false })
        if (cancelled) return
        setConfig(cfg)

        const startParam = getStartParam()
        if (INVITE_RE.test(startParam)) setPendingInvite(startParam.toUpperCase())

        const auth = await authenticate(cfg)
        if (cancelled) return
        setToken(auth.token)
        setUser(auth.user)
        identifyUser(auth.user.telegram_id, {
          name: auth.user.name,
          username: auth.user.username,
          is_admin: auth.user.is_admin,
        })

        if (auth.user.onboarded) {
          await Promise.all([
            api<Profile>('/me').then((me) => !cancelled && setUser(me)),
            api<{ crew: Crew | null }>('/crews/me').then((res) => !cancelled && setCrew(res.crew)),
            api<TodayData>('/challenges/today').then((data) => !cancelled && setToday(data)),
          ])
          track('app_opened', { is_new: auth.is_new })
        }
        if (!cancelled) setStatus('ready')
      } catch (err) {
        if (cancelled) return
        setError(errorMessage(err))
        setStatus('error')
      }
    }
    void boot()
    return () => {
      cancelled = true
    }
  }, [bootNonce])

  const value = useMemo<StoreValue>(
    () => ({
      config,
      user,
      crew,
      today,
      status,
      error,
      route,
      pendingInvite,
      toasts,
      navigate,
      setUser,
      setCrew,
      setToday,
      refreshProfile,
      refreshCrew,
      refreshToday,
      refreshAll,
      clearPendingInvite,
      reboot,
      toast,
    }),
    [
      config,
      user,
      crew,
      today,
      status,
      error,
      route,
      pendingInvite,
      toasts,
      navigate,
      refreshProfile,
      refreshCrew,
      refreshToday,
      refreshAll,
      clearPendingInvite,
      reboot,
      toast,
    ],
  )

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
}

export function useStore(): StoreValue {
  const ctx = useContext(StoreContext)
  if (!ctx) throw new Error('useStore must be used inside StoreProvider')
  return ctx
}

export { resetAnalytics, track }
