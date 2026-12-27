import { IconBolt, IconCheck, IconLock, IconUsers } from './Icons'
import { Sheet } from './ui'

const SECTIONS = [
  {
    icon: IconBolt,
    tone: 'text-violet-soft bg-violet/15',
    title: 'Brain Battle',
    lines: [
      'Har kuni 5 savol, har biriga 15 soniya.',
      "To'g'ri javob: +100 XP, qolgan har soniya uchun +3 XP.",
      'Bir kunda faqat bitta urinish — vaqt serverda hisoblanadi.',
    ],
  },
  {
    icon: IconUsers,
    tone: 'text-coral bg-coral/15',
    title: 'Social Battle',
    lines: [
      "Crew'ingiz ko'pchiligi nimani tanlashini toping.",
      'Javoblar kun oxirigacha (00:00) yashirin qoladi.',
      'Kamida 3 ishtirokchi va ko\'pchilikni topganlar +100 XP oladi.',
    ],
  },
  {
    icon: IconLock,
    tone: 'text-lime bg-lime/12',
    title: 'Crew va reyting',
    lines: [
      "3–10 kishilik jamoa tuzing, do'stlarni kod bilan taklif qiling.",
      "Har kuni crew hisobiga eng yaxshi 5 a'zo XPsi qo'shiladi.",
      "Hafta dushanbadan yakshanbagacha; durangda ko'proq kun qatnashgan jamoa yuqorida.",
      'Jamoa almashsangiz, eski XP eski jamoada qoladi.',
    ],
  },
]

export function RulesSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="O'yin qoidalari">
      <div className="flex flex-col gap-4">
        {SECTIONS.map((section) => (
          <div key={section.title} className="rounded-2xl border border-white/8 bg-ink-900/70 p-4">
            <div className="mb-2.5 flex items-center gap-2.5">
              <span className={`flex h-9 w-9 items-center justify-center rounded-xl ${section.tone}`}>
                <section.icon className="h-[18px] w-[18px]" />
              </span>
              <h4 className="font-display text-[15px] text-cream">{section.title}</h4>
            </div>
            <ul className="flex flex-col gap-2">
              {section.lines.map((line) => (
                <li key={line} className="flex items-start gap-2 text-[13.5px] leading-snug text-mute">
                  <IconCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-lime" />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
        <p className="text-center text-xs text-mute">
          XP → Level: keyingi daraja uchun 100 × (L − 1)² XP kerak.
        </p>
      </div>
    </Sheet>
  )
}
