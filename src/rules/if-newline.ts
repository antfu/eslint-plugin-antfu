import { createEslintRule } from '../utils'

export const RULE_NAME = 'if-newline'
export type MessageIds = 'missingIfNewline'
export type Options = []

export default createEslintRule<Options, MessageIds>({
  name: RULE_NAME,
  meta: {
    type: 'layout',
    docs: {
      description: 'Newline after if',
    },
    fixable: 'whitespace',
    schema: [],
    messages: {
      missingIfNewline: 'Expect newline after if',
    },
  },
  defaultOptions: [],
  create: (context) => {
    return {
      IfStatement(node) {
        const cons = node.consequent
        if (!cons || cons.type === 'BlockStatement')
          return
        if (node.test.loc.end.line === cons.loc.start.line) {
          context.report({
            node,
            loc: {
              start: node.test.loc.end,
              end: cons.loc.start,
            },
            messageId: 'missingIfNewline',
            fix(fixer) {
              return fixer.replaceTextRange([cons.range[0], cons.range[0]], '\n')
            },
          })
        }
      },
    }
  },
})
