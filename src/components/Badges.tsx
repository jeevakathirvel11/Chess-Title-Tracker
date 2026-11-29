import { Check, Minus, X } from 'lucide-react'
import type { GameResult } from '../types/lichess'
import { titleName } from '../utils/labels'

export function TitleBadge({ title }: { title: string }) {
  const top = ['GM', 'WGM'].includes(title.toUpperCase())
  return (
    <span
      title={titleName(title)}
      className={
        'inline-flex items-center rounded px-1.5 py-0.5 text-xs font-bold tracking-wide ' +
        (top ? 'bg-accent text-bg' : 'border border-accent/60 bg-accent/10 text-accent')
      }
    >
      {title}
    </span>
  )
}

const RESULT_STYLE: Record<GameResult, { label: string; classes: string; Icon: typeof Check }> = {
  win: { label: 'Win', classes: 'bg-win/15 text-win', Icon: Check },
  loss: { label: 'Loss', classes: 'bg-loss/15 text-loss', Icon: X },
  draw: { label: 'Draw', classes: 'bg-draw/15 text-draw', Icon: Minus },
}

/** Colour is never the only signal: each result also has an icon and a label. */
export function ResultBadge({ result }: { result: GameResult }) {
  const { label, classes, Icon } = RESULT_STYLE[result]
  return (
    <span className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-sm font-semibold ${classes}`}>
      <Icon aria-hidden="true" className="size-3.5" strokeWidth={3} />
      {label}
    </span>
  )
}
