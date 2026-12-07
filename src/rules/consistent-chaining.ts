import type { TSESTree } from '@typescript-eslint/utils'
import { createEslintRule } from '../utils'

export const RULE_NAME = 'consistent-chaining'
export type MessageIds = 'shouldWrap' | 'shouldNotWrap'
export type Options = [
  {
    allowLeadingPropertyAccess?: boolean
  },
]

export default createEslintRule<Options, MessageIds>({
  name: RULE_NAME,
  meta: {
    type: 'layout',
    docs: {
      description: 'Enforce consistent line breaks for chaining member access',
    },
    fixable: 'whitespace',
    schema: [
      {
        type: 'object',
        properties: {
          allowLeadingPropertyAccess: {
            type: 'boolean',
            description: 'Allow leading property access to be on the same line',
            default: true,
          },
        },
        additionalProperties: false,
      },
    ],
    messages: {
      shouldWrap: 'Should have line breaks between items, in node {{name}}',
      shouldNotWrap: 'Should not have line breaks between items, in node {{name}}',
    },
  },
  defaultOptions: [
    {
      allowLeadingPropertyAccess: true,
    },
  ],
  create: (context) => {
    const sourceCode = context.sourceCode
    const text = sourceCode.text

    // Single-line files can never have inconsistent line breaks
    if (!text.includes('\n'))
      return {}

    const allowLeadingPropertyAccess = context.options[0]?.allowLeadingPropertyAccess ?? true

    function checkChain(node: TSESTree.MemberExpression, root: TSESTree.Node): void {
      const members: TSESTree.MemberExpression[] = []
      let current: TSESTree.Node | undefined = node
      while (current) {
        switch (current.type) {
          case 'MemberExpression': {
            if (!current.computed)
              members.push(current)
            current = current.object
            break
          }
          case 'CallExpression': {
            current = current.callee
            break
          }
          case 'TSNonNullExpression': {
            current = current.expression
            break
          }
          default: {
            current = undefined
            break
          }
        }
      }

      // Need at least 2 non-computed members to ever have a mode conflict
      const count = members.length
      if (count < 2)
        return

      let leadingPropertyAccess = allowLeadingPropertyAccess
      let mode: 'single' | 'multi' | null = null

      for (let i = count - 1; i >= 0; i--) {
        const m = members[i]
        let currentMode: 'single' | 'multi'
        let token: TSESTree.Token | undefined
        let tokenBefore: TSESTree.Token | undefined

        if (m.object.loc.end.line === m.property.loc.start.line) {
          currentMode = 'single'
        }
        else {
          let p = m.object.range[1]
          const limit = m.property.range[0]
          let sawNewline = false
          let resolved = false
          while (p < limit) {
            const ch = text.charCodeAt(p)
            if (ch === 32 || ch === 9) {
              p++
            }
            else if (ch === 10 || ch === 13) {
              sawNewline = true
              p++
            }
            else if (ch === 46 /* . */ || (ch === 63 /* ? */ && text.charCodeAt(p + 1) === 46 /* . */)) {
              resolved = true
              break
            }
            else {
              break
            }
          }

          if (resolved) {
            currentMode = sawNewline ? 'multi' : 'single'
          }
          else {
            token = sourceCode.getTokenBefore(m.property)!
            tokenBefore = sourceCode.getTokenBefore(token)!
            currentMode = token.loc.start.line === tokenBefore.loc.end.line
              ? 'single'
              : 'multi'
          }
        }

        if (leadingPropertyAccess && currentMode === 'single') {
          const obj = m.object.type === 'TSNonNullExpression'
            ? m.object.expression
            : m.object
          const objType = obj.type
          if (objType === 'ThisExpression' || objType === 'Identifier' || objType === 'MemberExpression' || objType === 'Literal')
            continue
        }

        leadingPropertyAccess = false
        if (mode === null) {
          mode = currentMode
          continue
        }

        if (mode !== currentMode) {
          if (!token) {
            token = sourceCode.getTokenBefore(m.property)!
            tokenBefore = sourceCode.getTokenBefore(token)!
          }
          const reportMode = mode
          const reportToken = token
          const reportTokenBefore = tokenBefore!
          context.report({
            messageId: reportMode === 'single'
              ? 'shouldNotWrap'
              : 'shouldWrap',
            loc: reportToken.loc,
            data: {
              name: root.type,
            },
            fix(fixer) {
              if (reportMode === 'multi')
                return fixer.insertTextAfter(reportTokenBefore, '\n')
              else
                return fixer.removeRange([reportTokenBefore.range[1], reportToken.range[0]])
            },
          })
        }
      }
    }

    return {
      MemberExpression(node) {
        const parent = node.parent
        if (parent) {
          const parentType = parent.type
          if (parentType === 'MemberExpression')
            return
          if (parentType === 'CallExpression') {
            if (parent.callee !== node)
              return
            let prev: TSESTree.Node = parent
            let root: TSESTree.Node = parent
            let p = parent.parent
            while (p) {
              if (p.type === 'MemberExpression')
                return
              if (p.type === 'CallExpression') {
                if (p.callee !== prev)
                  return
                prev = p
                root = p
                p = p.parent
              }
              else {
                break
              }
            }
            if (root.loc.start.line === root.loc.end.line)
              return
            checkChain(node, root)
            return
          }
        }
        if (node.loc.start.line === node.loc.end.line)
          return
        checkChain(node, node)
      },
    }
  },
})
