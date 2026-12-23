import { translator } from "./i18n"
import { working } from "./activity"
import type { ChatPins } from "./pins"

// DELETE removes the entire session tree. Check nested subagents too.
function branchBusy(root: Session, known: Session[]) {
  if (working(root)) return true
  const children = new Map<string, Session[]>()
  for (const chat of known) {
    if (chat.serverId !== "local" || !chat.parentId) continue
    const siblings = children.get(chat.parentId) ?? []
    siblings.push(chat)
    children.set(chat.parentId, siblings)
  }
  const queue = [root.id]
  while (queue.length) {
    const id = queue.pop()!
    for (const child of children.get(id) ?? []) {
      if (working(child)) return true
      queue.push(child.id)
    }
    children.delete(id)
  }
  return false
}

export function chatActions(ctx: WindowContext, unread: StoreValue<string[]>, pins: ChatPins, reveal: () => void) {
  const t = translator(ctx)
  const sessions = ctx.GetService("Sessions")
  const server = ctx.GetService("Server")
  const menu = ctx.GetService("Menu")
  const dialog = ctx.GetService("Dialog")
  const pending = new Set<string>()
  const busy = (chat: Session) => branchBusy(chat, sessions.List({ server: "local" }))

  return async (id: string, event: UiEvent) => {
    if (pending.has(id)) return
    pending.add(id)
    function current() {
      const chat = sessions.Get(id, "local")
      if (!chat || chat.serverId !== "local" || chat.parentId)
        throw new Error(t("chat.unavailable"))
      return chat
    }
    try {
      const chat = current()
      const title = chat.title || t("chat.new")
      const blocked = busy(chat)
      const pinned = pins.has(id)
      const choice = await menu.OpenAsync({
        x: event.x, y: event.y, label: title,
        items: [
          { id: pinned ? "unpin" : "pin", title: t(pinned ? "chat.unpin" : "chat.pin"), icon: "dock-pin" },
          { id: "rename", title: t("chat.rename"), icon: "edit" },
          { id: "delete", title: blocked ? t("chat.blocked") : t("chat.delete"), enabled: !blocked, danger: true },
        ],
      })
      if (choice === "pin" || choice === "unpin") {
        current()
        pins.set(id, choice === "pin")
        if (choice === "pin") reveal()
        return
      }
      if (choice !== "rename" && choice !== "delete") return
      let body: { title: string } | undefined
      if (choice === "rename") {
        const next = await dialog.PromptAsync({
          title: t("chat.renameTitle"), initial: chat.title || "", placeholder: t("chat.title"),
          confirmLabel: t("save"), cancelLabel: t("cancel"),
        })
        if (next == null || next.trim() === chat.title) return
        if (!next.trim()) throw new Error(t("chat.empty"))
        body = { title: next.trim() }
      } else {
        if (blocked) return
        if (!await dialog.ConfirmAsync({
          title: t("chat.confirm", { title }),
          body: t("chat.warning"),
          confirmLabel: t("delete"), cancelLabel: t("cancel"), destructive: true,
        })) return
      }
      // The session may have changed while the menu or confirmation was open.
      const latest = current()
      if (latest.title !== chat.title) throw new Error(t("chat.changed"))
      if (choice === "delete" && busy(latest))
        throw new Error(t("chat.running"))
      const result = await server.RequestAsync(choice === "rename" ? "PATCH" : "DELETE",
        `/api/session/${server.EncodeUri(id)}`, body, { server: "local" })
      if (!result.ok) throw new Error(result.error || t("chat.api", { status: result.status }))
      if (choice === "delete") {
        pins.set(id, false)
        const ids = unread.Get()
        if (ids.includes(id)) unread.Set(ids.filter(key => key !== id))
      }
    } catch (error) {
      await dialog.AlertAsync({ title: t("chat.failed"), body: error instanceof Error ? error.message : String(error) })
    } finally {
      pending.delete(id)
    }
  }
}

export function draftActions(ctx: WindowContext) {
  const t = translator(ctx)
  const tabs = ctx.GetService("Tabs")
  const composer = ctx.GetService("Composer")
  const dialog = ctx.GetService("Dialog")
  const menu = ctx.GetService("Menu")
  const pending = new Set<string>()
  return async (tab: TabInfo, event: UiEvent) => {
    const current = () => tabs.List().find(item => item.id === tab.id && item.server === "local" &&
      item.kind === "draft" && !item.sessionId && item.directory === tab.directory)
    if (pending.has(tab.id) || !current()) return
    pending.add(tab.id)
    try {
      const action = await menu.OpenAsync({
        x: event.x, y: event.y, label: t("chat.new"),
        items: [{ id: "close", title: t("draft.close"), icon: "close" }],
      })
      const latest = current()
      if (action !== "close" || !latest) return
      // Only the active composer exposes text and attachments. Never focus a
      // background tab just to inspect it.
      const empty = latest.active && composer.Active() && composer.Directory() === tab.directory && composer.IsEmpty()
      if (!empty && !await dialog.ConfirmAsync({
        title: t("draft.confirm"), body: t("draft.warning", { path: tab.directory }),
        confirmLabel: t("draft.close"), cancelLabel: t("cancel"), destructive: true,
      })) return
      if (current()) tabs.Close(tab.id)
    } finally {
      pending.delete(tab.id)
    }
  }
}
