function prefix(id: string, lang: string): string {
  return `hamster.tts.pos.${id}.${lang}.`
}

function key(id: string, lang: string, rev: string): string {
  return `${prefix(id, lang)}${rev}`
}

function dropOtherRevisions(id: string, lang: string, keep: string): void {
  const stale: string[] = []
  for (let i = 0; i < localStorage.length; i++) {
    const name = localStorage.key(i)
    if (name !== null && name.startsWith(prefix(id, lang)) && name !== keep) stale.push(name)
  }
  for (const name of stale) localStorage.removeItem(name)
}

export function loadPosition(id: string, lang: string, rev: string): number {
  try {
    const value = Number(localStorage.getItem(key(id, lang, rev)))
    return Number.isFinite(value) && value > 0 ? value : 0
  } catch {
    return 0
  }
}

export function savePosition(id: string, lang: string, rev: string, sec: number): void {
  try {
    const name = key(id, lang, rev)
    localStorage.setItem(name, String(Math.round(sec * 10) / 10))
    dropOtherRevisions(id, lang, name)
  } catch {
    return
  }
}

export function clearPosition(id: string, lang: string, rev: string): void {
  try {
    localStorage.removeItem(key(id, lang, rev))
  } catch {
    return
  }
}
