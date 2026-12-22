import type { Translate } from "./i18n"

export function working(chat: Session) {
  return chat.busy || chat.status === "busy" || chat.status === "waiting-permission" || chat.status === "waiting-question"
}

// Desktop includes subagent requests in the root session's status.
// A project can have a new reply in one chat while another is still running.
export function activity(t: Translate, chats: Session[], activeId: string | undefined, unread: Set<string>) {
  let permission = false, question = false, busy = false, failed = false, fresh = false
  for (const chat of chats) {
    if (chat.status === "waiting-permission") permission = true
    else if (chat.status === "waiting-question") question = true
    else if (working(chat)) busy = true
    else if (chat.id !== activeId && chat.status === "error") failed = true
    else if (unread.has(chat.id)) fresh = true
  }
  const attention = permission && question ? t("status.both")
    : permission ? t("status.permission") : question ? t("status.question") : ""
  const error = !attention && !busy && failed
  return {
    attention, busy: !attention && busy, error, fresh: !attention && !error && fresh,
    label: attention || (busy ? t("status.busy") : error ? t("status.error") : fresh ? t("status.unread") : ""),
  }
}

// Native read receipts are private. Track successful background completions by ID.
export function trackUnread(ctx: WindowContext) {
  const sessions = ctx.GetService("Sessions")
  const unread = ctx.GetService("Store").Value<string[]>("unread", [])
  const server = ctx.GetService("Server")
  let focused = true

  function readCurrent() {
    if (!focused) return
    const chat = sessions.Routed()
    if (chat?.serverId !== "local") return
    const ids = unread.Get()
    if (ids.includes(chat.id)) unread.Set(ids.filter(value => value !== chat.id))
  }
  // Desktop 2.6.7 may omit serverId on the RoutedChanged payload.
  sessions.RoutedChanged.Connect(() => task.defer(readCurrent))
  ctx.FocusChanged.Connect(value => {
    focused = value
    if (focused) readCurrent()
  })
  // Another window may receive the completion after the focused window.
  unread.Changed.Connect(() => {
    if (focused) task.defer(readCurrent)
  })
  readCurrent()

  server.OnEvent<{ sessionID: string }>("session.execution.succeeded", { server: "local" }).Connect(event => {
    const id = event.data.sessionID
    if (!id || event.serverId !== "local") return
    const chat = sessions.Get(id, "local")
    if (!chat || chat.serverId !== "local" || chat.parentId) return
    const current = sessions.Routed()
    if (focused && current?.serverId === "local" && current.id === id) return
    const ids = unread.Get()
    if (!ids.includes(id)) unread.Set([...ids, id])
  })
  return unread
}
