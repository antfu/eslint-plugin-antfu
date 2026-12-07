import type { AST_NODE_TYPES, TSESTree } from '@typescript-eslint/utils'
import type { RuleFix, RuleFixer, RuleListener } from '@typescript-eslint/utils/ts-eslint'
import { createEslintRule, hasCommentInRange, hasNewlineBetween } from '../utils'

export const RULE_NAME = 'consistent-list-newline'
export type MessageIds = 'shouldWrap' | 'shouldNotWrap'
export type Options = [{
  ArrayExpression?: boolean
  ArrayPattern?: boolean
  ArrowFunctionExpression?: boolean
  CallExpression?: boolean
  ExportNamedDeclaration?: boolean
  FunctionDeclaration?: boolean
  FunctionExpression?: boolean
  IfStatement?: boolean
  ImportDeclaration?: boolean
  JSONArrayExpression?: boolean
  JSONObjectExpression?: boolean
  JSXOpeningElement?: boolean
  NewExpression?: boolean
  ObjectExpression?: boolean
  ObjectPattern?: boolean
  TSFunctionType?: boolean
  TSInterfaceDeclaration?: boolean
  TSTupleType?: boolean
  TSTypeLiteral?: boolean
  TSTypeParameterDeclaration?: boolean
  TSTypeParameterInstantiation?: boolean
}]

const MULTILINE_NODES = new Set<string>([
  'ArrayExpression',
  'FunctionDeclaration',
  'IfStatement',
  'ObjectExpression',
  'ObjectPattern',
  'TSTypeLiteral',
  'TSTupleType',
  'TSInterfaceDeclaration',
])

const RE_NEWLINE = /\r\n|\n/g

function isCommaToken(token: TSESTree.Token): boolean {
  return token.type === 'Punctuator' && token.value === ','
}

function compactItems(children: readonly (TSESTree.Node | null)[]): readonly TSESTree.Node[] {
  const len = children.length
  let hasNull = false
  for (let i = 0; i < len; i++) {
    if (children[i] == null) {
      hasNull = true
      break
    }
  }
  if (!hasNull)
    return children as readonly TSESTree.Node[]
  const result: TSESTree.Node[] = []
  for (let i = 0; i < len; i++) {
    const item = children[i]
    if (item != null)
      result.push(item)
  }
  return result
}

export default createEslintRule<Options, MessageIds>({
  name: RULE_NAME,
  meta: {
    type: 'layout',
    docs: {
      description: 'Enforce consistent line breaks inside braces and parentheses',
    },
    fixable: 'whitespace',
    schema: [
      {
        type: 'object',
        properties: {
          ArrayExpression: { type: 'boolean' },
          ArrayPattern: { type: 'boolean' },
          ArrowFunctionExpression: { type: 'boolean' },
          CallExpression: { type: 'boolean' },
          ExportNamedDeclaration: { type: 'boolean' },
          FunctionDeclaration: { type: 'boolean' },
          FunctionExpression: { type: 'boolean' },
          IfStatement: { type: 'boolean' },
          ImportDeclaration: { type: 'boolean' },
          JSONArrayExpression: { type: 'boolean' },
          JSONObjectExpression: { type: 'boolean' },
          JSXOpeningElement: { type: 'boolean' },
          NewExpression: { type: 'boolean' },
          ObjectExpression: { type: 'boolean' },
          ObjectPattern: { type: 'boolean' },
          TSFunctionType: { type: 'boolean' },
          TSInterfaceDeclaration: { type: 'boolean' },
          TSTupleType: { type: 'boolean' },
          TSTypeLiteral: { type: 'boolean' },
          TSTypeParameterDeclaration: { type: 'boolean' },
          TSTypeParameterInstantiation: { type: 'boolean' },
        } satisfies Record<keyof Options[0], { type: 'boolean' }>,
        additionalProperties: false,
      },
    ],
    messages: {
      shouldWrap: 'Should have line breaks between items, in node {{name}}',
      shouldNotWrap: 'Should not have line breaks between items, in node {{name}}',
    },
  },
  defaultOptions: [{}],
  create: (context, [options = {}] = [{}]) => {
    const sourceCode = context.sourceCode
    const text = sourceCode.text

    // Single-line files can never have inconsistent line breaks
    if (!text.includes('\n'))
      return {}

    const comments = sourceCode.ast.comments

    function removeLines(fixer: RuleFixer, start: number, end: number, delimiter?: string): RuleFix {
      const code = text.slice(start, end)
      return fixer.replaceTextRange([start, end], code.replace(RE_NEWLINE, delimiter ?? ''))
    }

    function getDelimiter(root: TSESTree.Node, current: TSESTree.Node): string | undefined {
      if (root.type !== 'TSInterfaceDeclaration' && root.type !== 'TSTypeLiteral')
        return
      const ch = text.charCodeAt(current.range[1] - 1)
      return ch === 44 /* , */ || ch === 59 /* ; */
        ? undefined
        : ','
    }

    function check(
      node: TSESTree.Node,
      items: readonly TSESTree.Node[],
      startLine: number,
      nextNode?: TSESTree.Node,
    ): void {
      const len = items.length
      if (len === 0)
        return

      if (startLine === -1) {
        let startToken: TSESTree.Token | null = null
        if (node.type === 'CallExpression') {
          const anchor = node.typeArguments
            ? node.typeArguments
            : node.callee.type === 'MemberExpression'
              ? node.callee.property
              : node.callee
          if (text.charCodeAt(anchor.range[1]) === 40 /* ( */) {
            startLine = anchor.loc.end.line
          }
          else {
            startToken = sourceCode.getTokenAfter(anchor)
            if (startToken?.type !== 'Punctuator')
              startToken = sourceCode.getTokenBefore(items[0])
            startLine = startToken!.loc.start.line
          }
        }
        else if (node.type === 'NewExpression') {
          startToken = sourceCode.getTokenBefore(items[0])
          startLine = startToken!.loc.start.line
        }
        else {
          startToken = sourceCode.getFirstToken(node)
          if (startToken?.type !== 'Punctuator')
            startToken = sourceCode.getTokenBefore(items[0])
          startLine = startToken!.loc.start.line
        }
      }

      const lastItem = items[len - 1]
      if (lastItem.loc.end.line === startLine) {
        const endToken = sourceCode.getTokenAfter(lastItem)
        if (startLine === endToken!.loc.end.line)
          return
      }

      const firstItem = items[0]
      const modeIsNewline = firstItem.loc.start.line !== startLine
      let lastLine = firstItem.loc.end.line

      if (modeIsNewline) {
        for (let i = 1; i < len; i++) {
          const item = items[i]
          if (item.loc.start.line === lastLine) {
            context.report({
              node: item,
              messageId: 'shouldWrap',
              data: {
                name: node.type,
              },
              fix(fixer) {
                return fixer.insertTextBefore(item, '\n')
              },
            })
          }
          lastLine = item.loc.end.line
        }
      }
      else {
        for (let i = 1; i < len; i++) {
          const item = items[i]
          if (item.loc.start.line !== lastLine) {
            const prevItem = items[i - 1]
            if (hasCommentInRange(comments, prevItem.range[1] - 1, item.range[0] + 1) && sourceCode.getCommentsBefore(item).length > 0)
              continue
            if (hasNewlineBetween(text, prevItem.range[1], item.range[0])) {
              context.report({
                node: item,
                messageId: 'shouldNotWrap',
                data: {
                  name: node.type,
                },
                fix(fixer) {
                  return removeLines(fixer, prevItem.range[1], item.range[0], getDelimiter(node, prevItem))
                },
              })
            }
          }
          lastLine = item.loc.end.line
        }
      }

      let endRange: number
      let endLine: number
      if (nextNode) {
        const tokenBeforeNext = sourceCode.getTokenBefore(nextNode)!
        if (tokenBeforeNext.range[0] < node.range[1]) {
          endRange = tokenBeforeNext.range[0]
          endLine = tokenBeforeNext.loc.start.line
        }
        else {
          endRange = node.range[1]
          endLine = node.loc.end.line
        }
      }
      else {
        endRange = node.range[1]
        endLine = node.loc.end.line
      }

      if (modeIsNewline) {
        if (endLine === lastLine) {
          context.report({
            node: lastItem,
            messageId: 'shouldWrap',
            data: {
              name: node.type,
            },
            fix(fixer) {
              return fixer.insertTextAfter(lastItem, '\n')
            },
          })
        }
      }
      else if (endLine !== lastLine) {
        // If there is only one multiline item, we allow the closing bracket to be on a different line
        if (len === 1 && !MULTILINE_NODES.has(node.type as AST_NODE_TYPES))
          return
        if (hasCommentInRange(comments, lastItem.range[1] - 1, endRange + 1)) {
          const nextToken = sourceCode.getTokenAfter(lastItem)
          if (sourceCode.getCommentsAfter(nextToken && isCommaToken(nextToken)
            ? nextToken
            : lastItem).length > 0) {
            return
          }
        }

        if (hasNewlineBetween(text, lastItem.range[1], endRange)) {
          context.report({
            node: lastItem,
            messageId: 'shouldNotWrap',
            data: {
              name: node.type,
            },
            fix(fixer) {
              const delimiter = len === 1
                ? ''
                : getDelimiter(node, lastItem)
              return removeLines(fixer, lastItem.range[1], endRange, delimiter)
            },
          })
        }
      }
    }

    if ((sourceCode.parserServices as any)?.isJSON) {
      const jsonListener: RuleListener = {}
      if (options.JSONArrayExpression !== false) {
        jsonListener.JSONArrayExpression = (node: TSESTree.ArrayExpression) => {
          if (node.elements.length === 0 || node.loc.start.line === node.loc.end.line)
            return
          if (hasCommentInRange(comments, node.range[0], node.range[1]))
            return
          check(node, compactItems(node.elements), node.loc.start.line)
        }
      }
      if (options.JSONObjectExpression !== false) {
        jsonListener.JSONObjectExpression = (node: TSESTree.ObjectExpression) => {
          if (node.properties.length === 0 || node.loc.start.line === node.loc.end.line)
            return
          if (hasCommentInRange(comments, node.range[0], node.range[1]))
            return
          check(node, node.properties, node.loc.start.line)
        }
      }
      return jsonListener
    }

    const listenser = {
      ObjectExpression: (node) => {
        if (node.properties.length === 0 || node.loc.start.line === node.loc.end.line)
          return
        check(node, node.properties, node.loc.start.line)
      },
      ArrayExpression: (node) => {
        if (node.elements.length === 0 || node.loc.start.line === node.loc.end.line)
          return
        check(node, compactItems(node.elements), node.loc.start.line)
      },
      ImportDeclaration: (node) => {
        const specs = node.specifiers
        if (specs.length === 0 || node.loc.start.line === node.loc.end.line)
          return
        if (specs[0].type === 'ImportDefaultSpecifier') {
          if (specs.length === 1)
            return
          check(node, specs.slice(1), -1)
        }
        else {
          check(node, specs, -1)
        }
      },
      ExportNamedDeclaration: (node) => {
        if (node.specifiers.length === 0 || node.loc.start.line === node.loc.end.line)
          return
        check(node, node.specifiers, -1)
      },
      FunctionDeclaration: (node) => {
        if (node.params.length === 0 || node.loc.start.line === node.loc.end.line)
          return
        const nextNode = node.returnType || node.body
        if (node.loc.start.line === nextNode.loc.start.line)
          return
        check(node, node.params, -1, nextNode)
      },
      FunctionExpression: (node) => {
        if (node.params.length === 0 || node.loc.start.line === node.loc.end.line)
          return
        const nextNode = node.returnType || node.body
        if (node.loc.start.line === nextNode.loc.start.line)
          return
        check(node, node.params, -1, nextNode)
      },
      IfStatement: (node) => {
        if (node.loc.start.line === node.loc.end.line)
          return
        const cons = node.consequent
        if (node.loc.start.line === cons.loc.start.line)
          return
        const test = node.test
        if (node.loc.start.line === test.loc.end.line) {
          // Fast-path: `if (a)\n  body` where `)` is on the same line as `if` and `test`
          let p = test.range[1]
          const limit = cons.range[0]
          while (p < limit) {
            const ch = text.charCodeAt(p)
            if (ch === 32 || ch === 9) {
              p++
              continue
            }
            if (ch === 41 /* ) */)
              return
            break
          }
        }
        check(node, [test], -1, cons)
      },
      ArrowFunctionExpression: (node) => {
        if (node.params.length <= 1 || node.loc.start.line === node.loc.end.line)
          return
        const nextNode = node.returnType || node.body
        if (node.loc.start.line === nextNode.loc.start.line)
          return
        check(node, node.params, -1, nextNode)
      },
      CallExpression: (node) => {
        if (node.arguments.length === 0 || node.loc.start.line === node.loc.end.line)
          return
        const anchor = node.typeArguments
          ? node.typeArguments
          : node.callee.type === 'MemberExpression'
            ? node.callee.property
            : node.callee
        if (anchor.loc.end.line === node.loc.end.line)
          return
        check(
          node,
          node.arguments,
          text.charCodeAt(anchor.range[1]) === 40 /* ( */
            ? anchor.loc.end.line
            : -1,
        )
      },
      TSInterfaceDeclaration: (node) => {
        const members = node.body.body
        if (members.length === 0 || node.body.loc.start.line === node.body.loc.end.line)
          return
        check(node, members, node.body.loc.start.line)
      },
      TSTypeLiteral: (node) => {
        if (node.members.length === 0 || node.loc.start.line === node.loc.end.line)
          return
        check(node, node.members, node.loc.start.line)
      },
      TSTupleType: (node) => {
        if (node.elementTypes.length === 0 || node.loc.start.line === node.loc.end.line)
          return
        check(node, node.elementTypes, node.loc.start.line)
      },
      TSFunctionType: (node) => {
        if (node.params.length === 0 || node.loc.start.line === node.loc.end.line)
          return
        if (node.returnType && node.loc.start.line === node.returnType.loc.start.line)
          return
        check(node, node.params, -1)
      },
      NewExpression: (node) => {
        if (node.arguments.length === 0 || node.loc.start.line === node.loc.end.line)
          return
        const anchor = node.typeArguments || node.callee
        if (anchor.loc.end.line === node.loc.end.line)
          return
        check(node, node.arguments, -1)
      },
      TSTypeParameterDeclaration(node) {
        if (node.params.length === 0 || node.loc.start.line === node.loc.end.line)
          return
        check(node, node.params, node.loc.start.line)
      },
      TSTypeParameterInstantiation(node) {
        if (node.params.length === 0 || node.loc.start.line === node.loc.end.line)
          return
        check(node, node.params, node.loc.start.line)
      },
      ObjectPattern(node) {
        if (node.properties.length === 0 || node.loc.start.line === node.loc.end.line)
          return
        if (node.typeAnnotation && node.loc.start.line === node.typeAnnotation.loc.start.line)
          return
        check(node, node.properties, node.loc.start.line, node.typeAnnotation)
      },
      ArrayPattern(node) {
        if (node.elements.length === 0 || node.loc.start.line === node.loc.end.line)
          return
        check(node, compactItems(node.elements), node.loc.start.line)
      },
      JSXOpeningElement(node) {
        const attrs = node.attributes
        if (attrs.length === 0 || node.loc.start.line === node.loc.end.line)
          return
        for (let i = 0; i < attrs.length; i++) {
          if (attrs[i].loc.start.line !== attrs[i].loc.end.line)
            return
        }
        check(node, attrs, node.loc.start.line)
      },
      JSONArrayExpression(node: TSESTree.ArrayExpression) {
        if (node.elements.length === 0 || node.loc.start.line === node.loc.end.line)
          return
        if (hasCommentInRange(comments, node.range[0], node.range[1]))
          return
        check(node, compactItems(node.elements), node.loc.start.line)
      },
      JSONObjectExpression(node: TSESTree.ObjectExpression) {
        if (node.properties.length === 0 || node.loc.start.line === node.loc.end.line)
          return
        if (hasCommentInRange(comments, node.range[0], node.range[1]))
          return
        check(node, node.properties, node.loc.start.line)
      },
    } satisfies RuleListener

    type KeysListener = keyof typeof listenser
    type KeysOptions = keyof Options[0]

    // Type assertion to check if all keys are exported
    exportType<KeysListener, KeysOptions>()
    exportType<KeysOptions, KeysListener>()

    for (const key in options) {
      if (options[key as KeysOptions] === false)
        delete listenser[key as KeysListener]
    }

    return listenser
  },
})

// eslint-disable-next-line unused-imports/no-unused-vars, ts/explicit-function-return-type
function exportType<A, B extends A>() {}
