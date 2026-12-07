import { createEslintRule } from '../utils'

export const RULE_NAME = 'no-import-node-modules-by-path'
export type MessageIds = 'noImportNodeModulesByPath'
export type Options = []

export default createEslintRule<Options, MessageIds>({
  name: RULE_NAME,
  meta: {
    type: 'problem',
    docs: {
      description: 'Prevent importing modules in `node_modules` folder by relative or absolute path',
    },
    schema: [],
    messages: {
      noImportNodeModulesByPath: 'Do not import modules in `node_modules` folder by path',
    },
  },
  defaultOptions: [],
  create: (context) => {
    return {
      ImportDeclaration(node) {
        if (node.source.value.includes('/node_modules/')) {
          context.report({
            node,
            messageId: 'noImportNodeModulesByPath',
          })
        }
      },
      CallExpression(node) {
        const callee = node.callee
        if (callee.type !== 'Identifier' || callee.name !== 'require')
          return
        const arg = node.arguments[0]
        if (arg?.type === 'Literal' && typeof arg.value === 'string' && arg.value.includes('/node_modules/')) {
          context.report({
            node,
            messageId: 'noImportNodeModulesByPath',
          })
        }
      },
    }
  },
})
