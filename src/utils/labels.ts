const SPEED_LABELS: Record<string, string> = {
  ultraBullet: 'UltraBullet',
  bullet: 'Bullet',
  blitz: 'Blitz',
  rapid: 'Rapid',
  classical: 'Classical',
  correspondence: 'Correspondence',
}

export function speedLabel(speed: string): string {
  return SPEED_LABELS[speed] ?? speed
}

const TITLE_NAMES: Record<string, string> = {
  GM: 'Grandmaster',
  WGM: 'Woman Grandmaster',
  IM: 'International Master',
  WIM: 'Woman International Master',
  FM: 'FIDE Master',
  WFM: 'Woman FIDE Master',
  NM: 'National Master',
  CM: 'Candidate Master',
  WCM: 'Woman Candidate Master',
  WNM: 'Woman National Master',
  LM: 'Lichess Master',
}

/** Tooltip text; unknown future codes are shown as-is rather than guessed at. */
export function titleName(code: string): string {
  return TITLE_NAMES[code.toUpperCase()] ?? `Lichess title ${code}`
}
