import { unindent } from '@antfu/utils'
import { createEslintRule } from '../utils'

export type MessageIds = 'indent-unindent'
export type Options = [{
  indent?: number
  tags?: string[]
}]

const DEFAULT_TAGS = ['$', 'unindent', 'unIndent']
const RE_LEADING_WS = /^\s*/

function isAsciiWs(ch: number): boolean {
  return ch === 32 || ch === 9 || ch === 13 || ch === 12 || ch === 11
}

function getBaseIndent(line: string): string {
  const len = line.length
  let i = 0
  while (i < len) {
    const ch = line.charCodeAt(i)
    if (ch === 32 || ch === 9 || ch === 12 || ch === 11) {
      i++
    }
    else if (ch >= 128) {
      return line.match(RE_LEADING_WS)?.[0] ?? ''
    }
    else {
      break
    }
  }
  return i === 0
    ? ''
    : line.slice(0, i)
}

function isValidUnindent(value: string, baseIndent: string, targetIndent: string): boolean {
  const len = value.length
  const baseLen = baseIndent.length
  const targetLen = targetIndent.length
  const end = len - baseLen - 1
  if (end < 1 || value.charCodeAt(0) !== 10 || value.charCodeAt(end) !== 10 || !value.endsWith(baseIndent))
    return false

  // Single all-whitespace line matching targetIndent -> pure === '' -> matches `\n${targetIndent}\n${baseIndent}`
  if (end - 1 === targetLen && value.startsWith(targetIndent, 1))
    return true

  let pos = 1
  let lineIdx = 0
  let hasExactMinIndent = false
  let lastLineIsWs = false

  while (pos <= end) {
    const nl = value.indexOf('\n', pos)
    const lineEnd = nl === -1 || nl > end
      ? end
      : nl

    if (lineEnd - pos < targetLen || !value.startsWith(targetIndent, pos))
      return false

    let p = pos + targetLen
    let lineIsWs = true
    if (p < lineEnd) {
      const ch0 = value.charCodeAt(p)
      if (ch0 >= 128)
        return false
      if (!isAsciiWs(ch0)) {
        lineIsWs = false
        hasExactMinIndent = true
      }
      else {
        p++
        while (p < lineEnd) {
          const ch = value.charCodeAt(p)
          if (ch >= 128)
            return false
          if (!isAsciiWs(ch)) {
            lineIsWs = false
            break
          }
          p++
        }
      }
    }

    if (lineIdx === 0 && lineIsWs)
      return false
    lastLineIsWs = lineIsWs
    lineIdx++
    pos = lineEnd + 1
  }

  return !lastLineIsWs && hasExactMinIndent
}

export default createEslintRule<Options, MessageIds>({
  name: 'indent-unindent',
  meta: {
    type: 'layout',
    docs: {
      description: 'Enforce consistent indentation in `unindent` template tag',
    },
    fixable: 'code',
    schema: [
      {
        type: 'object',
        properties: {
          indent: {
            type: 'number',
            minimum: 0,
            default: 2,
          },
          tags: {
            type: 'array',
            items: {
              type: 'string',
            },
          },
        },
        additionalProperties: false,
      },
    ],
    messages: {
      'indent-unindent': 'Consistent indentation in unindent tag',
    },
  },
  defaultOptions: [{}],
  create(context) {
    const sourceCode = context.sourceCode

    const {
      tags = DEFAULT_TAGS,
      indent = 2,
    } = context.options?.[0] ?? {}

    const indentStr = ' '.repeat(indent)
    const tagSet = tags.length > 3
      ? new Set(tags)
      : null

    return {
      TaggedTemplateExpression(node) {
        const id = node.tag
        if (!id || id.type !== 'Identifier')
          return
        if (tagSet
          ? !tagSet.has(id.name)
          : !tags.includes(id.name)) {
          return
        }
        if (node.quasi.quasis.length !== 1)
          return
        const quasi = node.quasi.quasis[0]
        const value = quasi.value.raw
        const baseIndent = getBaseIndent(sourceCode.lines[node.loc.start.line - 1])
        const targetIndent = baseIndent + indentStr

        if (isValidUnindent(value, baseIndent, targetIndent))
          return

        const pure = unindent([value] as any)
        let final = pure
          .split('\n')
          .map(line => targetIndent + line)
          .join('\n')

        final = `\n${final}\n${baseIndent}`

        if (final !== value) {
          context.report({
            node: quasi,
            messageId: 'indent-unindent',
            fix: fixer => fixer.replaceText(quasi, `\`${final}\``),
          })
        }
      },
    }
  },
})
