import { z } from 'zod'
import type { ChatMessage } from '../services/articleChat'
import type { SpeechLang } from '../services/tts'

const MAX_CHAT_MESSAGES = 40
const MAX_CHAT_USER_MESSAGE_CHARS = 4000
const MAX_CHAT_MODEL_MESSAGE_CHARS = 40_000

const createBodySchema = z.object({ url: z.string().min(1) })

export function parseCreateUrl(body: unknown): string | null {
  const parsed = createBodySchema.safeParse(body)
  return parsed.success ? parsed.data.url : null
}

const audioBodySchema = z.object({
  lang: z.enum(['en', 'ja']),
  savedOnly: z.boolean().optional(),
})

type AudioBody = { ok: true; lang: SpeechLang; savedOnly: boolean } | { ok: false; error: string }

export function parseAudioBody(body: unknown): AudioBody {
  const parsed = audioBodySchema.safeParse(body ?? {})
  if (parsed.success) {
    return { ok: true, lang: parsed.data.lang, savedOnly: parsed.data.savedOnly === true }
  }
  const field = parsed.error.issues[0]?.path[0]
  return field === 'savedOnly'
    ? { ok: false, error: 'savedOnly must be a boolean' }
    : { ok: false, error: "lang must be 'en' or 'ja'" }
}

const readBodySchema = z.object({ isRead: z.boolean() })

export function parseReadState(body: unknown): boolean | null {
  const parsed = readBodySchema.safeParse(body)
  return parsed.success ? parsed.data.isRead : null
}

const chatMessageSchema = z.object({
  role: z.enum(['user', 'model']),
  text: z.string().refine((text) => text.trim() !== ''),
})

const chatBodySchema = z.object({
  messages: z.array(chatMessageSchema).min(1).max(MAX_CHAT_MESSAGES),
})

function fitsTurn(message: ChatMessage, index: number): boolean {
  const expected = index % 2 === 0 ? 'user' : 'model'
  const maxChars =
    message.role === 'model' ? MAX_CHAT_MODEL_MESSAGE_CHARS : MAX_CHAT_USER_MESSAGE_CHARS
  return message.role === expected && message.text.length <= maxChars
}

export function parseChatMessages(body: unknown): ChatMessage[] | null {
  const parsed = chatBodySchema.safeParse(body)
  if (!parsed.success) return null
  const { messages } = parsed.data
  if (!messages.every(fitsTurn)) return null
  return messages[messages.length - 1].role === 'user' ? messages : null
}
