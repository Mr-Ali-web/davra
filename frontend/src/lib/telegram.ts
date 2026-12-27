import sdk from '@twa-dev/sdk'

type TelegramWebApp = {
  initData: string
  initDataUnsafe?: { start_param?: string }
  ready: () => void
  expand: () => void
  setHeaderColor: (color: string) => void
  setBackgroundColor: (color: string) => void
  disableVerticalSwipes?: () => void
  openTelegramLink: (url: string) => void
  HapticFeedback: {
    impactOccurred: (style: string) => void
    notificationOccurred: (type: string) => void
  }
}

const fromSdk = sdk as unknown as { default?: TelegramWebApp } & Partial<TelegramWebApp>
const fromWindow =
  typeof window !== 'undefined'
    ? (window as unknown as { Telegram?: { WebApp?: TelegramWebApp } }).Telegram?.WebApp
    : undefined
const WebApp =
  fromWindow ??
  fromSdk.default ??
  (typeof fromSdk.initData === 'string' ? (fromSdk as TelegramWebApp) : undefined)

export const isTelegram = Boolean(WebApp?.initData && WebApp.initData.length > 0)

export function initTelegram(): void {
  if (!WebApp || !isTelegram) return
  try {
    WebApp.ready()
    WebApp.expand()
    WebApp.setHeaderColor('#0A0C14')
    WebApp.setBackgroundColor('#0A0C14')
    if (typeof WebApp.disableVerticalSwipes === 'function') WebApp.disableVerticalSwipes()
  } catch {
    /* older Telegram clients may not support every call */
  }
}

export function getInitData(): string {
  return WebApp && isTelegram ? WebApp.initData : ''
}

export function getStartParam(): string {
  let param = ''
  if (WebApp && isTelegram) {
    try {
      param = WebApp.initDataUnsafe?.start_param || ''
    } catch {
      param = ''
    }
  }
  if (!param) {
    param = new URLSearchParams(window.location.search).get('startapp') || ''
  }
  return String(param).trim()
}

export function openTelegramLink(url: string): void {
  if (WebApp && isTelegram) {
    try {
      WebApp.openTelegramLink(url)
      return
    } catch {
      /* fall back to window.open */
    }
  }
  window.open(url, '_blank', 'noopener,noreferrer')
}

export function shareUrl(url: string, text: string): void {
  const share = `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`
  openTelegramLink(share)
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    try {
      const area = document.createElement('textarea')
      area.value = text
      area.style.position = 'fixed'
      area.style.opacity = '0'
      document.body.appendChild(area)
      area.select()
      const ok = document.execCommand('copy')
      document.body.removeChild(area)
      return ok
    } catch {
      return false
    }
  }
}

type HapticKind = 'light' | 'medium' | 'heavy' | 'success' | 'error' | 'warning'

export function haptic(kind: HapticKind): void {
  if (!WebApp || !isTelegram) return
  try {
    if (kind === 'success' || kind === 'error' || kind === 'warning') {
      WebApp.HapticFeedback.notificationOccurred(kind)
    } else {
      WebApp.HapticFeedback.impactOccurred(kind)
    }
  } catch {
    /* haptics are optional */
  }
}
