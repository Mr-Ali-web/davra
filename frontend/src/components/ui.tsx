import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { useStore } from '../state/store'
import { IconCheck, IconX } from './Icons'

type Variant = 'primary' | 'soft' | 'ghost' | 'danger' | 'outline' | 'violet' | 'coral'
type Size = 'sm' | 'md' | 'lg'

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  size?: Size
  loading?: boolean
  full?: boolean
}

const VARIANTS: Record<Variant, string> = {
  primary:
    'bg-lime text-ink-950 hover:bg-lime-soft shadow-[0_10px_30px_-10px_rgba(200,255,61,0.55)]',
  soft: 'bg-white/8 text-cream hover:bg-white/12 border border-white/10',
  ghost: 'text-mute hover:text-cream',
  danger: 'bg-rose/15 text-rose border border-rose/30 hover:bg-rose/25',
  outline: 'border border-lime/45 text-lime hover:bg-lime/10',
  violet:
    'bg-[#5b3ce6] text-white hover:bg-[#6848f0] shadow-[0_10px_30px_-10px_rgba(124,92,255,0.6)]',
  coral: 'bg-coral text-ink-950 hover:brightness-110 shadow-[0_10px_30px_-10px_rgba(255,122,89,0.55)]',
}

const SIZES: Record<Size, string> = {
  sm: 'h-9 px-3.5 text-[13px] rounded-xl',
  md: 'h-12 px-5 text-[15px] rounded-2xl',
  lg: 'h-14 px-6 text-base rounded-2xl',
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  full = false,
  className = '',
  children,
  disabled,
  ...rest
}: ButtonProps) {
  return (
    <button
      type="button"
      className={`inline-flex items-center justify-center gap-2 font-semibold transition select-none active:scale-[0.97] disabled:opacity-50 disabled:pointer-events-none ${VARIANTS[variant]} ${SIZES[size]} ${full ? 'w-full' : ''} ${className}`}
      disabled={disabled || loading}
      {...rest}
    >
      {loading ? <Spinner className="h-4 w-4" /> : null}
      {children}
    </button>
  )
}

export function Spinner({ className = 'h-5 w-5' }: { className?: string }) {
  return (
    <span
      className={`inline-block animate-spin rounded-full border-2 border-white/20 border-t-lime ${className}`}
      aria-label="Yuklanmoqda"
    />
  )
}

const AVATAR_TONES = [
  'bg-violet/25 text-violet-soft',
  'bg-lime/20 text-lime',
  'bg-coral/25 text-coral',
  'bg-sky/25 text-sky',
  'bg-mint/20 text-mint',
  'bg-amber/25 text-amber',
]

export function avatarTone(seed: string | number): string {
  const text = String(seed)
  let hash = 0
  for (let i = 0; i < text.length; i += 1) hash = (hash * 31 + text.charCodeAt(i)) | 0
  return AVATAR_TONES[Math.abs(hash) % AVATAR_TONES.length]
}

const AVATAR_SIZES = {
  xs: 'h-7 w-7 text-sm rounded-xl',
  sm: 'h-9 w-9 text-base rounded-xl',
  md: 'h-11 w-11 text-xl rounded-2xl',
  lg: 'h-14 w-14 text-2xl rounded-2xl',
  xl: 'h-20 w-20 text-4xl rounded-3xl',
}

export function Avatar({
  emoji,
  seed,
  size = 'md',
  className = '',
}: {
  emoji?: string | null
  seed?: string | number
  size?: keyof typeof AVATAR_SIZES
  className?: string
}) {
  const tone = avatarTone(seed ?? emoji ?? 'davra')
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center leading-none ${tone} ${AVATAR_SIZES[size]} ${className}`}
      aria-hidden="true"
    >
      {emoji || '🎮'}
    </span>
  )
}

export function Card({
  children,
  className = '',
  onClick,
}: {
  children: ReactNode
  className?: string
  onClick?: () => void
}) {
  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={`card block w-full text-left transition active:scale-[0.99] ${className}`}
      >
        {children}
      </button>
    )
  }
  return <div className={`card ${className}`}>{children}</div>
}

export function Sheet({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean
  onClose: () => void
  title?: string
  children: ReactNode
}) {
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center" role="dialog" aria-modal="true">
      <button
        type="button"
        aria-label="Yopish"
        className="absolute inset-0 bg-ink-950/75 backdrop-blur-sm animate-fade"
        onClick={onClose}
      />
      <div className="relative z-10 max-h-[86dvh] w-full max-w-[480px] overflow-y-auto rounded-t-[28px] border-t border-white/10 bg-ink-850 p-5 pb-[max(1.75rem,env(safe-area-inset-bottom))] no-scrollbar animate-rise">
        <div className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-white/15" />
        {title ? <h3 className="mb-3 font-display text-lg text-cream">{title}</h3> : null}
        {children}
      </div>
    </div>
  )
}

export function ProgressBar({
  value,
  className = '',
  tone = 'lime',
}: {
  value: number
  className?: string
  tone?: 'lime' | 'violet' | 'coral' | 'mint'
}) {
  const pct = Math.max(0, Math.min(100, Math.round(value * 100)))
  const toneClass = {
    lime: 'bg-lime',
    violet: 'bg-violet',
    coral: 'bg-coral',
    mint: 'bg-mint',
  }[tone]
  return (
    <div className={`h-2 w-full overflow-hidden rounded-full bg-white/8 ${className}`}>
      <div
        className={`h-full rounded-full transition-[width] duration-500 ${toneClass}`}
        style={{ width: `${pct}%` }}
      />
    </div>
  )
}

export function Logo({ className = 'text-2xl' }: { className?: string }) {
  return (
    <span className={`font-display font-extrabold tracking-wide text-cream ${className}`}>
      DAVRA<span className="text-lime">.</span>
    </span>
  )
}

export function Chip({
  children,
  tone = 'neutral',
  className = '',
}: {
  children: ReactNode
  tone?: 'neutral' | 'lime' | 'violet' | 'coral' | 'mint' | 'rose' | 'amber' | 'sky'
  className?: string
}) {
  const tones = {
    neutral: 'bg-white/8 text-mute border-white/10',
    lime: 'bg-lime/15 text-lime border-lime/25',
    violet: 'bg-violet/20 text-violet-soft border-violet/30',
    coral: 'bg-coral/15 text-coral border-coral/30',
    mint: 'bg-mint/15 text-mint border-mint/25',
    rose: 'bg-rose/15 text-rose border-rose/25',
    amber: 'bg-amber/15 text-amber border-amber/25',
    sky: 'bg-sky/15 text-sky border-sky/25',
  }[tone]
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${tones} ${className}`}
    >
      {children}
    </span>
  )
}

export function ToastHost() {
  const { toasts } = useStore()
  if (!toasts.length) return null
  return (
    <div className="pointer-events-none flex shrink-0 flex-col items-center gap-2 px-4 pt-3">
      {toasts.map((t) => {
        const tone =
          t.tone === 'success'
            ? 'border-mint/40 text-mint'
            : t.tone === 'error'
              ? 'border-rose/40 text-rose'
              : 'border-white/15 text-cream'
        return (
          <div
            key={t.id}
            className={`animate-rise max-w-[420px] rounded-2xl border bg-ink-850/95 px-4 py-3 text-sm font-medium shadow-xl backdrop-blur ${tone}`}
          >
            {t.message}
          </div>
        )
      })}
    </div>
  )
}

export function ErrorBox({ message }: { message: string }) {
  return (
    <div className="flex items-start gap-2 rounded-2xl border border-rose/30 bg-rose/10 px-4 py-3 text-sm text-rose">
      <IconX className="mt-0.5 h-4 w-4 shrink-0" />
      <span>{message}</span>
    </div>
  )
}

export function DoneIcon({ className = 'h-5 w-5' }: { className?: string }) {
  return <IconCheck className={className} />
}
