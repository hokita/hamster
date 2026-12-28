const SPECIFIC_RULE_WINS =
  'Where another rule in these instructions is more specific, follow that rule instead.'

const SUBJECTS = {
  article: { voice: 'author', japaneseOpener: '「本記事では…」' },
  video: { voice: 'speaker', japaneseOpener: '「この動画では…」' },
} as const

export function detailedWritingRules(noun: keyof typeof SUBJECTS): string {
  const { voice, japaneseOpener } = SUBJECTS[noun]
  return [
    `Summary writing rules. ${SPECIFIC_RULE_WINS}`,
    `- Lead with the main point: the overview's first sentence states the ${noun}'s conclusion,`,
    `  result, or recommendation, not its topic. When that point is the ${voice}'s opinion or advice,`,
    `  say so in that sentence and name the ${voice} if the ${noun} does ("Jane Doe argues that…").`,
    '- Prefer concrete facts: names, numbers, dates, versions, amounts, and results, as the',
    `  ${noun} states them.`,
    `- No filler and no hype: never open with "This ${noun} discusses…" or ${japaneseOpener}, no`,
    `  "in today's world" scene-setting, no restating the title, no praise the ${noun} does not back up.`,
    `- Keep every condition, caveat, and limitation the ${noun} attaches to a claim, next to that claim.`,
    `- Attribute opinions to the ${voice}, and say plainly when the ${noun} is uncertain or gives`,
    '  no evidence.',
  ].join('\n')
}

export const SHORT_WRITING_RULES = [
  "State the conclusion or result first, not the topic. If it is the author's opinion, say whose it is.",
  'Keep the key concrete fact (a name, number, date, version, or result) when the detailed summary has one, and any condition that changes what the claim means.',
  'No filler or hype: do not open with "This article…" or 「この記事は…」.',
  SPECIFIC_RULE_WINS,
].join('\n')
