const HTML_BLOCK_NAMES = new Set([
  'address',
  'article',
  'aside',
  'base',
  'basefont',
  'blockquote',
  'body',
  'caption',
  'center',
  'col',
  'colgroup',
  'dd',
  'details',
  'dialog',
  'dir',
  'div',
  'dl',
  'dt',
  'fieldset',
  'figcaption',
  'figure',
  'footer',
  'form',
  'frame',
  'frameset',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'head',
  'header',
  'hr',
  'html',
  'iframe',
  'legend',
  'li',
  'link',
  'main',
  'menu',
  'menuitem',
  'nav',
  'noframes',
  'ol',
  'optgroup',
  'option',
  'p',
  'param',
  'search',
  'section',
  'summary',
  'table',
  'tbody',
  'td',
  'tfoot',
  'th',
  'thead',
  'title',
  'tr',
  'track',
  'ul',
])

const INDENTED_CODE = /^(?: {0,3}\t| {4})/

const ATX_HEADING = /^#{1,6}(?:\s|$)/
const FENCE = /^(?:`{3,}|~{3,})/
const BLOCKQUOTE = /^>/
const LIST_ITEM = /^(?:[-*+]|\d{1,9}[.)])(?:\s|$)/
const THEMATIC_BREAK = /^([-*_])\s*(?:\1\s*){2,}$/

const HTML_RAW_TAG = /^<(?:pre|script|style|textarea)(?:\s|>|$)/i
const HTML_COMMENT = /^<!--/
const HTML_INSTRUCTION = /^<\?/
const HTML_DECLARATION = /^<![A-Za-z]/
const HTML_CDATA = /^<!\[CDATA\[/
const HTML_BLOCK_TAG = /^<\/?([A-Za-z][A-Za-z0-9-]*)(?:\s|\/?>|$)/
const HTML_ATTRIBUTE_VALUE = String.raw`(?:[^\s"'=<>\x60/]+|'[^']*'|"[^"]*"|(?=\/))`
const HTML_ATTRIBUTE = String.raw`\s+[A-Za-z_:][\w.:-]*(?:\s*=\s*${HTML_ATTRIBUTE_VALUE})*`
const HTML_COMPLETE_TAG = new RegExp(
  String.raw`^(?:<[A-Za-z][A-Za-z0-9-]*(?:${HTML_ATTRIBUTE})*\s*\/?>|<\/[A-Za-z][A-Za-z0-9-]*\s*>)\s*$`
)

const STARTS: RegExp[] = [
  ATX_HEADING,
  FENCE,
  BLOCKQUOTE,
  LIST_ITEM,
  THEMATIC_BREAK,
  HTML_RAW_TAG,
  HTML_COMMENT,
  HTML_INSTRUCTION,
  HTML_DECLARATION,
  HTML_CDATA,
  HTML_COMPLETE_TAG,
]

function opensHtmlBlockTag(text: string): boolean {
  const name = HTML_BLOCK_TAG.exec(text)?.[1]
  return name !== undefined && HTML_BLOCK_NAMES.has(name.toLowerCase())
}

export function leadingSpaces(line: string): number {
  return line.length - line.replace(/^ +/, '').length
}

export function startsBlock(line: string, contentIndent: number): boolean {
  const content = line.slice(Math.min(leadingSpaces(line), contentIndent))
  if (INDENTED_CODE.test(content)) return true
  const text = content.trim()
  return opensHtmlBlockTag(text) || STARTS.some((start) => start.test(text))
}
