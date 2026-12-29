import { GoogleGenAI } from '@google/genai'

const API_VERSION = 'v1beta'

export function createGeminiClient(apiKey: string): GoogleGenAI {
  return new GoogleGenAI({ apiKey, apiVersion: API_VERSION })
}
