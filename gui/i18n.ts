export function translator(ctx: WindowContext) {
  const i18n = ctx.GetService("I18n")
  return (key: string, args?: Record<string, unknown>) => i18n.T(key, args)
}

export type Translate = ReturnType<typeof translator>
