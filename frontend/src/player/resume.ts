function key(id: string, lang: string): string {
  return `hamster.tts.pos.${id}.${lang}`
}

export function loadPosition(id: string, lang: string): number {
  try {
    const value = Number(localStorage.getItem(key(id, lang)))
    return Number.isFinite(value) && value > 0 ? value : 0
  } catch {
    return 0
  }
}

export function savePosition(id: string, lang: string, sec: number): void {
  try {
    localStorage.setItem(key(id, lang), String(Math.round(sec * 10) / 10))
  } catch {
    return
  }
}

export function clearPosition(id: string, lang: string): void {
  try {
    localStorage.removeItem(key(id, lang))
  } catch {
    return
  }
}
