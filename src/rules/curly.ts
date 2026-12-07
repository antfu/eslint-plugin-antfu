import type { TSESTree } from '@typescript-eslint/utils'
import { createEslintRule } from '../utils'

export const RULE_NAME = 'curly'
export type MessageIds = 'missingCurlyBrackets'
export type Options = []

function requireCurly(body: TSESTree.Statement | TSESTree.Expression): boolean {
  if (!body)
    return false
  // already has curly brackets
  if (body.type === 'BlockStatement')
    return true
  // nested statements
  switch (body.type) {
    case 'IfStatement':
    case 'WhileStatement':
    case 'DoWhileStatement':
    case 'ForStatement':
    case 'ForInStatement':
    case 'ForOfStatement':
      return true
  }
  const statement = body.type === 'ExpressionStatement'
    ? body.expression
    : body
  // multiline
  return statement.loc.start.line !== statement.loc.end.line
}

export default createEslintRule<Options, MessageIds>({
  name: RULE_NAME,
  meta: {
    type: 'layout',
    docs: {
      description: 'Enforce Anthony\'s style of curly bracket',
    },
    fixable: 'whitespace',
    schema: [],
    messages: {
      missingCurlyBrackets: 'Expect curly brackets',
    },
  },
  defaultOptions: [],
  create: (context) => {
    const sourceCode = context.sourceCode

    function wrapCurly(body: TSESTree.Statement): void {
      context.report({
        node: body,
        messageId: 'missingCurlyBrackets',
        * fix(fixer) {
          yield fixer.insertTextAfter(body, '\n}')
          const token = sourceCode.getTokenBefore(body)
          yield fixer.insertTextAfterRange(token!.range, ' {')
        },
      })
    }

    function checkWhile(node: TSESTree.WhileStatement | TSESTree.DoWhileStatement): void {
      const body = node.body
      if (body.type === 'BlockStatement')
        return
      if (requireCurly(body) || requireCurly(node.test))
        wrapCurly(body)
    }

    function checkFor(node: TSESTree.ForStatement | TSESTree.ForInStatement | TSESTree.ForOfStatement): void {
      const body = node.body
      if (body.type !== 'BlockStatement' && requireCurly(body))
        wrapCurly(body)
    }

    return {
      IfStatement(node) {
        const parent = node.parent
        // Already handled by the upper level if statement
        if (parent.type === 'IfStatement' && parent.alternate === node)
          return

        if (!node.alternate) {
          const cons = node.consequent
          if (cons.type !== 'BlockStatement' && (requireCurly(cons) || (node.test && requireCurly(node.test))))
            wrapCurly(cons)
          return
        }

        let hasNonBlock = false
        let needsCurly = false
        let cur: TSESTree.IfStatement | null = node
        while (cur) {
          const cons = cur.consequent
          if (cons.type === 'BlockStatement') {
            needsCurly = true
          }
          else {
            hasNonBlock = true
            if (!needsCurly && requireCurly(cons))
              needsCurly = true
          }
          if (!needsCurly && cur.test && requireCurly(cur.test))
            needsCurly = true

          const alt: TSESTree.Statement | null = cur.alternate
          if (!alt) {
            cur = null
          }
          else if (alt.type === 'IfStatement') {
            cur = alt
          }
          else {
            if (alt.type === 'BlockStatement') {
              needsCurly = true
            }
            else {
              hasNonBlock = true
              if (!needsCurly && requireCurly(alt))
                needsCurly = true
            }
            cur = null
          }
        }

        if (!hasNonBlock || !needsCurly)
          return

        cur = node
        while (cur) {
          if (cur.consequent.type !== 'BlockStatement')
            wrapCurly(cur.consequent)
          const alt: TSESTree.Statement | null = cur.alternate
          if (!alt)
            break
          if (alt.type === 'IfStatement') {
            cur = alt
          }
          else {
            if (alt.type !== 'BlockStatement')
              wrapCurly(alt)
            break
          }
        }
      },
      WhileStatement: checkWhile,
      DoWhileStatement: checkWhile,
      ForStatement: checkFor,
      ForInStatement: checkFor,
      ForOfStatement: checkFor,
    }
  },
})
