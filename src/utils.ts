import type { RuleListener, RuleWithMeta, RuleWithMetaAndName } from '@typescript-eslint/utils/eslint-utils'
import type { RuleContext } from '@typescript-eslint/utils/ts-eslint'
import type { Rule } from 'eslint'

const blobUrl = 'https://github.com/antfu/eslint-plugin-antfu/blob/main/src/rules/'

export type RuleModule<
  T extends readonly unknown[],
> = Rule.RuleModule & {
  defaultOptions: T
}

/**
 * Creates reusable function to create rules with default options and docs URLs.
 *
 * @param urlCreator Creates a documentation URL for a given rule name.
 * @returns Function to create a rule with the docs URL format.
 */
function RuleCreator(urlCreator: (name: string) => string) {
  // This function will get much easier to call when this is merged https://github.com/Microsoft/TypeScript/pull/26349
  // TODO - when the above PR lands; add type checking for the context.report `data` property
  return function createNamedRule<
    TOptions extends readonly unknown[],
    TMessageIds extends string,
  >({
    name,
    meta,
    ...rule
  }: Readonly<RuleWithMetaAndName<TOptions, TMessageIds>>): RuleModule<TOptions> {
    return createRule<TOptions, TMessageIds>({
      meta: {
        ...meta,
        docs: {
          ...meta.docs,
          url: urlCreator(name),
        },
      },
      ...rule,
    })
  }
}

/**
 * Creates a well-typed TSESLint custom ESLint rule without a docs URL.
 *
 * @returns Well-typed TSESLint custom ESLint rule.
 * @remarks It is generally better to provide a docs URL function to RuleCreator.
 */
function createRule<
  TOptions extends readonly unknown[],
  TMessageIds extends string,
>({
  create,
  defaultOptions,
  meta,
}: Readonly<RuleWithMeta<TOptions, TMessageIds>>): RuleModule<TOptions> {
  const emptyOptions = [] as unknown as TOptions
  return {
    create: ((
      context: Readonly<RuleContext<TMessageIds, TOptions>>,
    ): RuleListener => {
      const options = context.options
      if (options.length === 0)
        return create(context, emptyOptions)
      const optionsWithDefault = options.map((opt, index) => {
        return {
          ...defaultOptions?.[index] || {},
          ...opt || {},
        }
      }) as unknown as TOptions
      return create(context, optionsWithDefault)
    }) as any,
    defaultOptions: defaultOptions as TOptions,
    meta: meta as any,
  }
}

export const createEslintRule = RuleCreator(
  ruleName => `${blobUrl}${ruleName}.md`,
) as any as <TOptions extends readonly unknown[], TMessageIds extends string>({ name, meta, ...rule }: Readonly<RuleWithMetaAndName<TOptions, TMessageIds>>) => RuleModule<TOptions>

export function hasCommentInRange(
  comments: readonly { range: readonly [number, number] }[] | undefined,
  start: number,
  end: number,
): boolean {
  if (!comments || comments.length === 0)
    return false
  let lo = 0
  let hi = comments.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (comments[mid].range[0] <= start)
      lo = mid + 1
    else
      hi = mid
  }
  return lo < comments.length && comments[lo].range[1] < end
}

export function hasNewlineBetween(text: string, start: number, end: number): boolean {
  const idx = text.indexOf('\n', start)
  return idx !== -1 && idx < end
}

const warned = new Set<string>()

export function warnOnce(message: string): void {
  if (warned.has(message))
    return
  warned.add(message)
  console.warn(message)
}
