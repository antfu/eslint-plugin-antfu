import { createEslintRule } from '../utils'

export const RULE_NAME = 'top-level-function'
export type MessageIds = 'topLevelFunctionDeclaration'
export type Options = []

export default createEslintRule<Options, MessageIds>({
  name: RULE_NAME,
  meta: {
    type: 'problem',
    docs: {
      description: 'Enforce top-level functions to be declared with function keyword',
    },
    fixable: 'code',
    schema: [],
    messages: {
      topLevelFunctionDeclaration: 'Top-level functions should be declared with function keyword',
    },
  },
  defaultOptions: [],
  create: (context) => {
    const text = context.sourceCode.text

    return {
      VariableDeclaration(node) {
        const parentType = node.parent.type
        if (parentType !== 'Program' && parentType !== 'ExportNamedDeclaration')
          return

        if (node.kind !== 'const' || node.declarations.length !== 1 || node.declare)
          return

        const declaration = node.declarations[0]
        const init = declaration.init
        if (!init || (init.type !== 'ArrowFunctionExpression' && init.type !== 'FunctionExpression'))
          return
        const id = declaration.id
        if (id?.type !== 'Identifier' || id.typeAnnotation)
          return
        const body = init.body
        if (body.type !== 'BlockStatement' && id.loc.start.line === body.loc.end.line)
          return

        context.report({
          node,
          loc: {
            start: id.loc.start,
            end: body.loc.start,
          },
          messageId: 'topLevelFunctionDeclaration',
          fix(fixer) {
            // The function can call itself by its own name
            if (init.type === 'FunctionExpression' && init.id && init.id.name !== id.name)
              return null

            const textName = text.slice(id.range[0], id.range[1])
            const textArgs = init.params.length
              ? text.slice(init.params[0].range[0], init.params[init.params.length - 1].range[1])
              : ''
            const textBody = body.type === 'BlockStatement'
              ? text.slice(body.range[0], body.range[1])
              : `{\n  return ${text.slice(body.range[0], body.range[1])}\n}`
            const textGeneric = init.typeParameters
              ? text.slice(init.typeParameters.range[0], init.typeParameters.range[1])
              : ''
            const textTypeReturn = init.returnType
              ? text.slice(init.returnType.range[0], init.returnType.range[1])
              : ''
            const textAsync = init.async ? 'async ' : ''
            const textGenerator = init.generator ? '*' : ''

            const final = `${textAsync}function${textGenerator} ${textName} ${textGeneric}(${textArgs})${textTypeReturn} ${textBody}`
            return fixer.replaceTextRange([node.range[0], node.range[1]], final)
          },
        })
      },
    }
  },
})
