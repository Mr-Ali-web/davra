import posthog from 'posthog-js'

const KEY = import.meta.env.VITE_POSTHOG_KEY
const HOST = import.meta.env.VITE_POSTHOG_HOST || 'https://us.i.posthog.com'

let enabled = false
let identified = false

export function initAnalytics(): void {
  if (!KEY || enabled) return
  try {
    posthog.init(KEY, {
      api_host: HOST,
      capture_pageview: false,
      person_profiles: 'identified_only',
      autocapture: false,
    })
    enabled = true
  } catch {
    enabled = false
  }
}

export function identifyUser(telegramId: number, props: Record<string, unknown> = {}): void {
  if (!enabled) return
  try {
    if (!identified) {
      posthog.identify(String(telegramId), props)
      identified = true
    } else {
      posthog.setPersonProperties(props)
    }
  } catch {
    /* analytics must never break the game */
  }
}

export function resetAnalytics(): void {
  if (!enabled) return
  try {
    posthog.reset()
    identified = false
  } catch {
    /* ignore */
  }
}

export function track(event: string, props: Record<string, unknown> = {}): void {
  if (!enabled) return
  try {
    posthog.capture(event, props)
  } catch {
    /* ignore */
  }
}
