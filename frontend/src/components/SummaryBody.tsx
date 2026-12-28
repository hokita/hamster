import type { ReactNode } from 'react'
import Markdown from 'react-markdown'
import type { Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { textLanguage } from '../textLanguage'

const DISALLOWED_ELEMENTS = ['a']

function SummaryImageText({ alt }: { alt?: string }) {
  return <>{alt}</>
}

const LEGACY_BULLET = /^([ \t]*)・[ \t]*(?=\S)/gm

function normalizeLegacyBullets(summary: string): string {
  return summary.replace(LEGACY_BULLET, '$1- ')
}

function SummaryHeading({ children }: { children?: ReactNode }) {
  return <h3 className="m-0 mt-2 text-base font-semibold text-gray-900">{children}</h3>
}

const SUMMARY_COMPONENTS: Components = {
  p: ({ children }) => <p className="m-0">{children}</p>,
  h1: SummaryHeading,
  h2: SummaryHeading,
  h3: SummaryHeading,
  h4: SummaryHeading,
  h5: SummaryHeading,
  h6: SummaryHeading,
  ul: ({ children }) => <ul className="m-0 flex flex-col gap-1.5 list-disc pl-5">{children}</ul>,
  ol: ({ children }) => <ol className="m-0 flex flex-col gap-1.5 list-decimal pl-5">{children}</ol>,
  li: ({ children }) => <li className="pl-1">{children}</li>,
  strong: ({ children }) => <strong className="font-semibold text-gray-900">{children}</strong>,
  em: ({ children }) => <em className="italic">{children}</em>,
  code: ({ children }) => (
    <code className="rounded-md bg-gray-100 px-1 py-0.5 text-[0.9em] text-gray-800">
      {children}
    </code>
  ),
  pre: ({ children }) => (
    <pre className="m-0 overflow-x-auto rounded-md bg-gray-100 p-3 text-sm text-gray-800">
      {children}
    </pre>
  ),
  blockquote: ({ children }) => (
    <blockquote className="m-0 border-l-2 border-gray-200 pl-3 text-gray-600">
      {children}
    </blockquote>
  ),
  hr: () => <hr className="m-0 border-gray-200" />,
  img: SummaryImageText,
  table: ({ children }) => (
    <div className="overflow-x-auto">
      <table className="m-0 w-full border-collapse text-sm">{children}</table>
    </div>
  ),
  th: ({ children }) => (
    <th className="border-b border-gray-300 px-2 py-1.5 text-left font-semibold text-gray-900">
      {children}
    </th>
  ),
  td: ({ children }) => (
    <td className="border-b border-gray-200 px-2 py-1.5 align-top">{children}</td>
  ),
}

export default function SummaryBody({ summary }: { summary: string }) {
  return (
    <div lang={textLanguage(summary)} className="flex flex-col gap-3 text-gray-700 leading-relaxed">
      <Markdown
        components={SUMMARY_COMPONENTS}
        remarkPlugins={[remarkGfm]}
        disallowedElements={DISALLOWED_ELEMENTS}
        unwrapDisallowed
      >
        {normalizeLegacyBullets(summary)}
      </Markdown>
    </div>
  )
}
