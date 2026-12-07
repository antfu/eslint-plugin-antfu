import { createEslintRule } from '../utils'

export const RULE_NAME = 'no-ts-export-equal'
export type MessageIds = 'noTsExportEqual'
export type Options = []

function isTsFilename(filename: string): boolean {
  const dot = filename.lastIndexOf('.')
  if (dot === -1)
    return false
  const ext = filename.slice(dot + 1)
  return ext === 'ts' || ext === 'tsx' || ext === 'mts' || ext === 'cts'
}

export default createEslintRule<Options, MessageIds>({
  name: RULE_NAME,
  meta: {
    type: 'problem',
    docs: {
      description: 'Do not use `exports =`',
    },
    schema: [],
    messages: {
      noTsExportEqual: 'Use ESM `export default` instead',
    },
  },
  defaultOptions: [],
  create: (context) => {
    if (!isTsFilename(context.filename))
      return {}

    return {
      TSExportAssignment(node) {
        context.report({
          node,
          messageId: 'noTsExportEqual',
        })
      },
    }
  },
})
