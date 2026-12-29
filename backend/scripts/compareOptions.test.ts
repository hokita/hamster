import { join } from 'node:path'
import { describe, it, expect } from 'vitest'
import { MediaProcessing } from '@google/genai'
import { parseArticleCompareArgs, parseLiveCheckArgs } from './compareOptions'

describe('parseLiveCheckArgs', () => {
  it('defaults to the production model and video, with no processing mode', () => {
    expect(parseLiveCheckArgs([])).toEqual({
      model: 'gemini-3.8-flash',
      videoId: 'O_zcc6Xl12g',
      mediaProcessing: undefined,
    })
  })

  it('takes a model, a video id and a processing mode', () => {
    expect(
      parseLiveCheckArgs([
        '--model',
        'gemini-helium',
        '--video',
        'abcdefghijk',
        '--processing',
        'static',
      ])
    ).toEqual({
      model: 'gemini-helium',
      videoId: 'abcdefghijk',
      mediaProcessing: MediaProcessing.STATIC,
    })
  })

  it.each([
    ['agentic', MediaProcessing.AGENTIC],
    ['auto', MediaProcessing.AUTO],
  ])('maps --processing %s', (flag, expected) => {
    expect(parseLiveCheckArgs(['--processing', flag]).mediaProcessing).toBe(expected)
  })

  it('rejects an unknown processing mode', () => {
    expect(() => parseLiveCheckArgs(['--processing', 'fast'])).toThrow(
      '--processing must be one of static, agentic, auto'
    )
  })

  it('rejects an unknown flag', () => {
    expect(() => parseLiveCheckArgs(['--resolution', 'high'])).toThrow()
  })
})

describe('parseArticleCompareArgs', () => {
  it('needs a model', () => {
    expect(() => parseArticleCompareArgs([])).toThrow('--model is required')
  })

  it('writes under backend/compare-output/<model> by default, whatever the working directory', () => {
    expect(parseArticleCompareArgs(['--model', 'gemini-helium'])).toEqual({
      model: 'gemini-helium',
      outDir: join(__dirname, '..', 'compare-output', 'gemini-helium'),
    })
  })

  it('takes an output directory', () => {
    expect(
      parseArticleCompareArgs(['--model', 'gemini-helium', '--out', '/tmp/arm-b']).outDir
    ).toBe('/tmp/arm-b')
  })

  it('rejects an unknown flag', () => {
    expect(() => parseArticleCompareArgs(['--model', 'm', '--bookmark', 'x'])).toThrow()
  })
})
