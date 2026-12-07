import type { TSESTree } from '@typescript-eslint/utils'
import { createEslintRule } from '../utils'

export const RULE_NAME = 'reasonable-newline'
export type MessageIds = 'shouldBreakKeys' | 'shouldBreakItems' | 'shouldBreakSpreads' | 'shouldBreakChild' | 'shouldBreakTernary'
export type Options = [{
  /**
   * Objects with at least this many properties must be multiline,
   * when their line is also longer than `objectLineLength`.
   *
   * @default 4
   */
  minObjectProperties?: number
  /**
   * Line length that an object with enough properties must exceed to be required multiline.
   *
   * @default 40
   */
  objectLineLength?: number
  /**
   * Arrays with at least this many items must be multiline,
   * when their line is also longer than `arrayLineLength`.
   *
   * @default 4
   */
  minArrayItems?: number
  /**
   * Line length that an array with enough items must exceed to be required multiline.
   *
   * @default 40
   */
  arrayLineLength?: number
}]

/**
 * Identifiers, literals and plain member chains (`a.b?.c[0]`)
 */
function isSimple(node: TSESTree.Node): boolean {
  while (true) {
    switch (node.type) {
      case 'Identifier':
      case 'Literal':
      case 'ThisExpression':
        return true
      case 'MemberExpression':
        if (node.computed && !isSimple(node.property))
          return false
        node = node.object
        continue
      case 'ChainExpression':
        node = node.expression
        continue
      case 'TSAsExpression':
      case 'TSNonNullExpression':
      case 'TSSatisfiesExpression':
      case 'TSTypeAssertion':
        node = node.expression
        continue
      default:
        return false
    }
  }
}

function isComplexChild(node: TSESTree.Node): boolean {
  while (true) {
    switch (node.type) {
      case 'Property':
        node = node.value
        continue
      case 'Identifier':
      case 'Literal':
      case 'ThisExpression':
      case 'MemberExpression':
        return false
      case 'CallExpression':
      case 'NewExpression':
      case 'ConditionalExpression':
      case 'ArrowFunctionExpression':
      case 'FunctionExpression':
        return true
      case 'ArrayExpression':
        return node.elements.length > 0
      case 'ObjectExpression':
        return node.properties.length > 0
      case 'SpreadElement':
        return !isSimple(node.argument)
      case 'ChainExpression':
        return node.expression.type === 'CallExpression'
      case 'TSAsExpression':
      case 'TSNonNullExpression':
      case 'TSSatisfiesExpression':
      case 'TSTypeAssertion':
        node = node.expression
        continue
      default:
        return false
    }
  }
}

function isComma(token: TSESTree.Token): boolean {
  return token.type === 'Punctuator' && token.value === ','
}

function isQuestion(token: TSESTree.Token): boolean {
  return token.type === 'Punctuator' && token.value === '?'
}

function isColon(token: TSESTree.Token): boolean {
  return token.type === 'Punctuator' && token.value === ':'
}

/**
 * Collect gap ranges `[prevEnd, targetStart]` directly from `text` without touching
 * ESLint's TokenStore. Bails (`null`) if any gap contains a comment (`/` or `<`) or
 * unexpected punctuation so comments inside child nodes do not disable the fast path.
 * Returns:
 * - `null` if caller should fall back to TokenStore
 * - `undefined` if there are 0 gaps (already clean multiline)
 * - `number[]` of alternating `[start, end, ...]` pairs for each missing newline gap
 */
function collectFastListGaps(
  text: string,
  node: TSESTree.ArrayExpression | TSESTree.ObjectExpression,
  nodes: readonly TSESTree.Node[],
): number[] | undefined | null {
  const len = nodes.length
  let gaps: number[] | undefined

  // 1. Opening bracket -> first token
  const openEnd = node.range[0] + 1
  const firstStart = nodes[0].range[0]
  let p = openEnd
  let sawNewline = false
  while (p < firstStart) {
    const ch = text.charCodeAt(p)
    if (ch === 32 || ch === 9) {
      p++
    }
    else if (ch === 10 || ch === 13) {
      sawNewline = true
      p++
    }
    else if (ch === 47 /* / */ || ch === 60 /* < */) {
      return null
    }
    else {
      // e.g. `(` before first item
      break
    }
  }
  if (!sawNewline) {
    gaps = [openEnd, p]
  }

  // 2. Between items: find `,` after nodes[i-1], then scan whitespace to next token
  for (let i = 1; i < len; i++) {
    p = nodes[i - 1].range[1]
    const limit = nodes[i].range[0]
    let commaEnd = -1
    while (p < limit) {
      const ch = text.charCodeAt(p)
      if (ch === 44 /* , */) {
        commaEnd = p + 1
        p = commaEnd
        break
      }
      if (ch === 32 || ch === 9 || ch === 10 || ch === 13 || ch === 41 /* ) */) {
        p++
        continue
      }
      return null
    }
    if (commaEnd === -1)
      return null

    sawNewline = false
    while (p < limit) {
      const ch = text.charCodeAt(p)
      if (ch === 32 || ch === 9) {
        p++
      }
      else if (ch === 10 || ch === 13) {
        sawNewline = true
        p++
      }
      else if (ch === 47 /* / */ || ch === 60 /* < */) {
        return null
      }
      else {
        break
      }
    }
    if (!sawNewline) {
      if (!gaps)
        gaps = []
      gaps.push(commaEnd, p)
    }
  }

  // 3. Closing bracket: scan backwards from node.range[1] - 2
  const closePos = node.range[1] - 1
  const lastEnd = nodes[len - 1].range[1]
  p = closePos - 1
  sawNewline = false
  while (p >= lastEnd) {
    const ch = text.charCodeAt(p)
    if (ch === 32 || ch === 9) {
      p--
    }
    else if (ch === 10 || ch === 13) {
      sawNewline = true
      break
    }
    else if (ch === 44 /* , */ || ch === 41 /* ) */) {
      break
    }
    else {
      return null
    }
  }
  if (!sawNewline) {
    if (!gaps)
      gaps = []
    gaps.push(p + 1, closePos)
  }

  return gaps
}

/**
 * Scan between `from` and `to` for punctuator `chCode` (`?` or `:`).
 * Returns:
 * - `-1` if preceded by a newline with no comments/parens before `chCode` (already broken)
 * - `-2` if comments or unexpected characters (e.g. parens) require TokenStore fallback
 * - `>= 0` index of `chCode` when on the SAME line as `from` (and `from` is immediately `prev.range[1]`)
 */
function scanFastTernaryPunctuator(text: string, from: number, to: number, chCode: number): number {
  let p = from
  let sawNewline = false
  while (p < to) {
    const ch = text.charCodeAt(p)
    if (ch === 32 || ch === 9) {
      p++
    }
    else if (ch === 10 || ch === 13) {
      sawNewline = true
      p++
    }
    else if (ch === chCode) {
      return sawNewline
        ? -1
        : p
    }
    else {
      return -2
    }
  }
  return -2
}

export default createEslintRule<Options, MessageIds>({
  name: RULE_NAME,
  meta: {
    type: 'layout',
    docs: {
      description: 'Enforce multiline objects, arrays and ternaries when they are complex',
    },
    fixable: 'whitespace',
    schema: [
      {
        type: 'object',
        properties: {
          minObjectProperties: { type: 'integer', minimum: 1 },
          objectLineLength: { type: 'integer', minimum: 0 },
          minArrayItems: { type: 'integer', minimum: 1 },
          arrayLineLength: { type: 'integer', minimum: 0 },
        },
        additionalProperties: false,
      },
    ],
    messages: {
      shouldBreakKeys: 'Objects with {{count}} or more properties on a line longer than {{length}} should have line breaks between items',
      shouldBreakItems: 'Arrays with {{count}} or more items on a line longer than {{length}} should have line breaks between items',
      shouldBreakSpreads: 'Multiple spread elements should have line breaks between items',
      shouldBreakChild: 'Items containing calls, functions, ternaries, complex spreads or non-empty nested objects/arrays should have line breaks between items',
      shouldBreakTernary: 'Complex ternaries should have line breaks before `{{token}}`',
    },
  },
  defaultOptions: [
    {
      minObjectProperties: 4,
      objectLineLength: 40,
      minArrayItems: 4,
      arrayLineLength: 40,
    },
  ],
  create: (context, [options = {}] = [{}]) => {
    const sourceCode = context.sourceCode
    const text = sourceCode.text
    const minObjectProperties = options.minObjectProperties ?? 4
    const objectLineLength = options.objectLineLength ?? 40
    const minArrayItems = options.minArrayItems ?? 4
    const arrayLineLength = options.arrayLineLength ?? 40

    function isLong(node: TSESTree.Node, limit: number): boolean {
      const startLine = node.loc.start.line
      const endLine = node.loc.end.line
      if (startLine === endLine)
        return node.loc.end.column - node.loc.start.column > limit
      const lines = sourceCode.lines
      for (let line = startLine; line <= endLine; line++) {
        const start = line === startLine
          ? node.loc.start.column
          : 0
        const end = line === endLine
          ? node.loc.end.column
          : lines[line - 1].length
        if (end - start > limit)
          return true
      }
      return false
    }

    function checkList(
      node: TSESTree.ArrayExpression | TSESTree.ObjectExpression,
      items: readonly (TSESTree.Node | null)[],
      isObject: boolean,
    ): void {
      const len = items.length
      if (len === 0)
        return

      // Holes are rare enough, and breaking them would change nothing readable
      if (!isObject) {
        for (let i = 0; i < len; i++) {
          if (items[i] === null)
            return
        }
      }
      const nodes = items as readonly TSESTree.Node[]

      // For multiline lists, try fast-checking gaps first:
      // if already clean (0 gaps), skip complexity/length checks entirely.
      let fastGaps: number[] | undefined | null = null
      if (node.loc.start.line !== node.loc.end.line) {
        fastGaps = collectFastListGaps(text, node, nodes)
        if (fastGaps === undefined)
          return
      }

      let messageId: MessageIds | undefined
      if (isObject && len >= minObjectProperties && isLong(node, objectLineLength)) {
        messageId = 'shouldBreakKeys'
      }
      else if (!isObject && len >= minArrayItems && isLong(node, arrayLineLength)) {
        messageId = 'shouldBreakItems'
      }
      else {
        let spreadCount = 0
        let hasComplex = false
        for (let i = 0; i < len; i++) {
          const item = nodes[i]
          if (item.type === 'SpreadElement') {
            spreadCount++
            if (spreadCount > 1) {
              messageId = 'shouldBreakSpreads'
              break
            }
          }
          if (!hasComplex && isComplexChild(item))
            hasComplex = true
        }
        if (!messageId && hasComplex)
          messageId = 'shouldBreakChild'
      }
      if (!messageId)
        return

      if (fastGaps === null && node.loc.start.line === node.loc.end.line) {
        fastGaps = collectFastListGaps(text, node, nodes)
      }

      if (fastGaps !== null) {
        if (fastGaps === undefined)
          return
        const ranges = fastGaps
        context.report({
          node,
          messageId,
          data: isObject
            ? { count: minObjectProperties, length: objectLineLength }
            : { count: minArrayItems, length: arrayLineLength },
          * fix(fixer) {
            for (let i = 0; i < ranges.length; i += 2)
              yield fixer.replaceTextRange([ranges[i], ranges[i + 1]], '\n')
          },
        })
        return
      }

      // Fallback using TokenStore (nodes with comments in gaps or unusual syntax)
      let gaps: number[] | undefined

      const firstTarget = sourceCode.getTokenAfter(sourceCode.getFirstToken(node)!)!
      const firstPrev = sourceCode.getTokenBefore(firstTarget, { includeComments: true })!
      if (firstPrev.loc.end.line === firstTarget.loc.start.line)
        gaps = [firstPrev.range[1], firstTarget.range[0]]

      for (let i = 0; i < len - 1; i++) {
        const comma = sourceCode.getTokenAfter(nodes[i], { filter: isComma })!
        const target = sourceCode.getTokenAfter(comma)!
        const prev = sourceCode.getTokenBefore(target, { includeComments: true })!
        if (prev.loc.end.line === target.loc.start.line) {
          if (!gaps)
            gaps = []
          gaps.push(prev.range[1], target.range[0])
        }
      }

      const lastTarget = sourceCode.getLastToken(node)!
      const lastPrev = sourceCode.getTokenBefore(lastTarget, { includeComments: true })!
      if (lastPrev.loc.end.line === lastTarget.loc.start.line) {
        if (!gaps)
          gaps = []
        gaps.push(lastPrev.range[1], lastTarget.range[0])
      }

      if (!gaps)
        return

      const finalGaps = gaps
      context.report({
        node,
        messageId,
        data: isObject
          ? { count: minObjectProperties, length: objectLineLength }
          : { count: minArrayItems, length: arrayLineLength },
        * fix(fixer) {
          for (let i = 0; i < finalGaps.length; i += 2)
            yield fixer.replaceTextRange([finalGaps[i], finalGaps[i + 1]], '\n')
        },
      })
    }

    function reportTernaryToken(
      anchor: TSESTree.Node,
      filter: (token: TSESTree.Token) => boolean,
    ): void {
      const token = sourceCode.getTokenAfter(anchor, { filter })!
      const prev = sourceCode.getTokenBefore(token, { includeComments: true })!
      if (prev.loc.end.line === token.loc.start.line) {
        context.report({
          loc: token.loc,
          messageId: 'shouldBreakTernary',
          data: { token: token.value },
          fix: fixer => fixer.replaceTextRange([prev.range[1], token.range[0]], '\n'),
        })
      }
    }

    function checkTernary(node: TSESTree.ConditionalExpression): void {
      if (isSimple(node.test) && isSimple(node.consequent) && isSimple(node.alternate))
        return

      const qPos = scanFastTernaryPunctuator(text, node.test.range[1], node.consequent.range[0], 63 /* ? */)
      if (qPos >= 0) {
        const endLoc = node.test.loc.end
        const col = endLoc.column + (qPos - node.test.range[1])
        const prevEnd = node.test.range[1]
        context.report({
          loc: {
            start: { line: endLoc.line, column: col },
            end: { line: endLoc.line, column: col + 1 },
          },
          messageId: 'shouldBreakTernary',
          data: { token: '?' },
          fix: fixer => fixer.replaceTextRange([prevEnd, qPos], '\n'),
        })
      }
      else if (qPos === -2) {
        reportTernaryToken(node.test, isQuestion)
      }

      const cPos = scanFastTernaryPunctuator(text, node.consequent.range[1], node.alternate.range[0], 58 /* : */)
      if (cPos >= 0) {
        const endLoc = node.consequent.loc.end
        const col = endLoc.column + (cPos - node.consequent.range[1])
        const prevEnd = node.consequent.range[1]
        context.report({
          loc: {
            start: { line: endLoc.line, column: col },
            end: { line: endLoc.line, column: col + 1 },
          },
          messageId: 'shouldBreakTernary',
          data: { token: ':' },
          fix: fixer => fixer.replaceTextRange([prevEnd, cPos], '\n'),
        })
      }
      else if (cPos === -2) {
        reportTernaryToken(node.consequent, isColon)
      }
    }

    return {
      ArrayExpression: node => checkList(node, node.elements, false),
      ObjectExpression: node => checkList(node, node.properties, true),
      ConditionalExpression: checkTernary,
    }
  },
})
