import { leadingSpaces, startsBlock } from './markdownBlockStart'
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

const FENCED_BLOCK =
  /^\s*(?:(`{3,})[^`\n]*\n[\s\S]*?^\s*\1`*|(~{3,})[^\n]*\n[\s\S]*?^\s*\2~*)\s*$/gm

const DELIMITER_CELL = /^\s*:?-+:?\s*$/

function tableCells(line: string): string[] {
  const row = line
    .trim()
    .replace(/^\|/, '')
    .replace(/(?<!\\)\|$/, '')
  return row.split(/(?<!\\)\|/)
}

function isDelimiterRow(line: string): boolean {
  return line.includes('|') && tableCells(line).every((cell) => DELIMITER_CELL.test(cell))
}

function startsTable(header: string, delimiter: string | undefined): boolean {
  const indent = leadingSpaces(header)
  return (
    delimiter !== undefined &&
    !startsBlock(header, indent) &&
    !startsBlock(delimiter, indent) &&
    isDelimiterRow(delimiter) &&
    tableCells(header).length === tableCells(delimiter).length
  )
}

function continuesTable(line: string, indent: number): boolean {
  return line.trim() !== '' && !startsBlock(line, indent)
}

function withoutTables(lines: string[]): string[] {
  const kept: string[] = []
  let index = 0
  while (index < lines.length) {
    if (startsTable(lines[index], lines[index + 1])) {
      const indent = leadingSpaces(lines[index])
      index += 2
      while (index < lines.length && continuesTable(lines[index], indent)) index++
    } else {
      kept.push(lines[index])
      index++
    }
  }
  return kept
}

export const MAX_SPEECH_SENTENCE_CHARS = 80

interface Cut {
  headEnd: number
  tailStart: number
}

const graphemes = new Intl.Segmenter('ja', { granularity: 'grapheme' })

function codePoints(text: string): number {
  return [...text].length
}

function replacing(sentence: string, marks: RegExp): Cut[] {
  return [...sentence.matchAll(marks)].map((match) => ({
    headEnd: match.index,
    tailStart: match.index + match[0].length,
  }))
}

function after(sentence: string, marks: RegExp): Cut[] {
  return [...sentence.matchAll(marks)].map((match) => {
    const end = match.index + match[0].length
    return { headEnd: end, tailStart: end }
  })
}

function graphemeBoundaries(sentence: string): Cut[] {
  return [...graphemes.segment(sentence)].map(({ index }) => ({
    headEnd: index,
    tailStart: index,
  }))
}

const CUT_TIERS: ((sentence: string) => Cut[])[] = [
  (sentence) => replacing(sentence, /、/g),
  (sentence) => [
    ...replacing(sentence, /[，・\u3000 ]/g),
    ...after(sentence, /[」』）)】〕］\]]/g),
  ],
  graphemeBoundaries,
]

function pieces(sentence: string, cut: Cut): [string, string] {
  return [sentence.slice(0, cut.headEnd) + '。', sentence.slice(cut.tailStart)]
}

function shortens(sentence: string, cut: Cut): boolean {
  const length = codePoints(sentence)
  return pieces(sentence, cut).every((piece) => piece !== '' && codePoints(piece) < length)
}

function bestCut(sentence: string): Cut | null {
  const middle = sentence.length / 2
  for (const tier of CUT_TIERS) {
    const cuts = tier(sentence).filter((cut) => shortens(sentence, cut))
    if (cuts.length > 0) {
      return cuts.reduce((best, cut) =>
        Math.abs(cut.headEnd - middle) < Math.abs(best.headEnd - middle) ? cut : best
      )
    }
  }
  return null
}

function shortSentence(sentence: string): string {
  if (codePoints(sentence) <= MAX_SPEECH_SENTENCE_CHARS) return sentence
  if (textLanguage(sentence) !== 'ja') return sentence
  const cut = bestCut(sentence)
  if (cut === null) return sentence
  return pieces(sentence, cut).map(shortSentence).join('')
}

export function shortSpeechSentences(text: string): string {
  return text
    .split(/(?<=[。．！？.!?])/)
    .map(shortSentence)
    .join('')
}

export function toSpeechText(markdown: string): string {
  const text = markdown
    .replace(FENCED_BLOCK, '')
    .split(/\n\s*\n/)
    .map((block) =>
      withoutTables(block.split('\n'))
        .map(speechLine)
        .filter((line) => line !== '')
        .join('\n')
    )
    .filter((block) => block !== '')
    .join('\n\n')
  return shortSpeechSentences(text)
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
