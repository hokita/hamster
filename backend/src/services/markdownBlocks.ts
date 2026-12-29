import type { Nodes } from 'mdast'
import { fromMarkdown } from 'mdast-util-from-markdown'
import { gfmFromMarkdown } from 'mdast-util-gfm'
import { gfm } from 'micromark-extension-gfm'

export interface LineRange {
  start: number
  end: number
}

const FENCES = ['```', '~~~']

function isFencedCode(node: Nodes, markdown: string): boolean {
  const offset = node.position?.start.offset
  return (
    node.type === 'code' &&
    offset !== undefined &&
    FENCES.some((fence) => markdown.startsWith(fence, offset))
  )
}

function collect(node: Nodes, markdown: string, ranges: LineRange[]): void {
  if (node.position && (node.type === 'table' || isFencedCode(node, markdown))) {
    ranges.push({ start: node.position.start.line, end: node.position.end.line })
    return
  }
  if ('children' in node) {
    for (const child of node.children) collect(child, markdown, ranges)
  }
}

export function unspokenLineRanges(markdown: string): LineRange[] {
  const tree = fromMarkdown(markdown, {
    extensions: [gfm()],
    mdastExtensions: [gfmFromMarkdown()],
  })
  const ranges: LineRange[] = []
  collect(tree, markdown, ranges)
  return ranges
}
