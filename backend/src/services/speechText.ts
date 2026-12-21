import { textLanguage } from './textLanguage'

const SENTENCE_END = /[.!?。．！？:：]$/

function headingSentence(heading: string): string {
  if (SENTENCE_END.test(heading)) return heading
  return heading + (textLanguage(heading) === 'ja' ? '。' : '.')
}

function speechLine(line: string): string {
  const trimmed = line.trim()
  const heading = /^#{1,6}\s+(.*)$/.exec(trimmed)
  const text = heading ? heading[1] : trimmed.replace(/^[-*+]\s+/, '')
  const plain = text
    .replace(/\*\*/g, '')
    .replace(/[\u{10000}-\u{10FFFF}]/gu, '')
    .replace(/ {2,}/g, ' ')
    .trim()
  return heading && plain ? headingSentence(plain) : plain
}

function isTableLine(line: string): boolean {
  return line.trim().startsWith('|')
}

export const MAX_SPEECH_SENTENCE_CHARS = 80

function shortSentence(sentence: string): string {
  if ([...sentence].length <= MAX_SPEECH_SENTENCE_CHARS) return sentence
  const middle = sentence.length / 2
  const commas = [...sentence.matchAll(/、/g)]
    .map((match) => match.index)
    .filter((index) => index < sentence.length - 1)
  if (commas.length === 0) return sentence
  const at = commas.reduce((best, index) =>
    Math.abs(index - middle) < Math.abs(best - middle) ? index : best
  )
  return shortSentence(sentence.slice(0, at) + '。') + shortSentence(sentence.slice(at + 1))
}

function shortSentences(text: string): string {
  return text
    .split(/(?<=[。．！？.!?])/)
    .map(shortSentence)
    .join('')
}

export function toSpeechText(markdown: string): string {
  const text = markdown
    .split(/\n\s*\n/)
    .map((block) =>
      block
        .split('\n')
        .filter((line) => !isTableLine(line))
        .map(speechLine)
        .filter((line) => line !== '')
        .join('\n')
    )
    .filter((block) => block !== '')
    .join('\n\n')
  return shortSentences(text)
}

const SPLITTERS: ((text: string) => string[])[] = [
  (text) => text.split(/(?<=\n\n)(?=[^\n])/),
  (text) => text.split(/(?<=\n)(?=[^\n])/),
  (text) => text.split(/(?<=[。．！？]+\s*)(?=[^。．！？\s])|(?<=[.!?]\s+)(?=\S)/),
]

function byteLength(text: string): number {
  return Buffer.byteLength(text)
}

function hardSplit(text: string, maxBytes: number): string[] {
  const chunks: string[] = []
  let current = ''
  for (const char of text) {
    if (current && byteLength(current + char) > maxBytes) {
      chunks.push(current)
      current = ''
    }
    current += char
  }
  if (current) chunks.push(current)
  return chunks
}

function pack(pieces: string[], maxBytes: number): string[] {
  const chunks: string[] = []
  let current = ''
  for (const piece of pieces) {
    if (current && byteLength(current + piece) > maxBytes) {
      chunks.push(current)
      current = ''
    }
    current += piece
  }
  if (current) chunks.push(current)
  return chunks
}

function split(text: string, maxBytes: number, level: number): string[] {
  if (byteLength(text) <= maxBytes) return [text]
  const splitter = SPLITTERS[level]
  if (!splitter) return hardSplit(text, maxBytes)
  const pieces = splitter(text).flatMap((piece) => split(piece, maxBytes, level + 1))
  return pack(pieces, maxBytes)
}

export function chunkForTts(text: string, maxBytes: number): string[] {
  if (text === '') return []
  return split(text, maxBytes, 0)
}
