import { createEslintRule } from '../utils'

export const RULE_NAME = 'import-dedupe'
export type MessageIds = 'importDedupe'
export type Options = []

export default createEslintRule<Options, MessageIds>({
  name: RULE_NAME,
  meta: {
    type: 'problem',
    docs: {
      description: 'Fix duplication in imports',
    },
    fixable: 'code',
    schema: [],
    messages: {
      importDedupe: 'Expect no duplication in imports',
    },
  },
  defaultOptions: [],
  create: (context) => {
    const sourceCode = context.sourceCode

    return {
      ImportDeclaration(node) {
        const specifiers = node.specifiers
        const len = specifiers.length
        if (len <= 1)
          return

        if (len === 2) {
          if (specifiers[0].local.name === specifiers[1].local.name) {
            const n = specifiers[1]
            context.report({
              node,
              loc: {
                start: n.loc.end,
                end: n.loc.start,
              },
              messageId: 'importDedupe',
              fix(fixer) {
                const s = n.range[0]
                let e = n.range[1]
                if (sourceCode.text.charCodeAt(e) === 44 /* , */)
                  e += 1
                return fixer.removeRange([s, e])
              },
            })
          }
          return
        }

        const names = new Set<string>()
        for (let i = 0; i < len; i++) {
          const n = specifiers[i]
          const id = n.local.name
          if (names.has(id)) {
            context.report({
              node,
              loc: {
                start: n.loc.end,
                end: n.loc.start,
              },
              messageId: 'importDedupe',
              fix(fixer) {
                const s = n.range[0]
                let e = n.range[1]
                if (sourceCode.text.charCodeAt(e) === 44 /* , */)
                  e += 1
                return fixer.removeRange([s, e])
              },
            })
          }
          else {
            names.add(id)
          }
        }
      },
    }
  },
})
