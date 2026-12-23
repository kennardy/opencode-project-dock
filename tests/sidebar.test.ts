import { expect, test } from "bun:test"
import { activity } from "../gui/activity"
import { chatActions, draftActions } from "../gui/chat-actions"
import { chatPins } from "../gui/pins"
import { saveProject } from "../gui/projects"

const translate = (key: string) => key
const root = { id: "root", title: "Notes", serverId: "local", status: "idle" }
const base = { I18n: { T: translate } }
const context = services => ({ GetService: name => services[name] })
function memory(initial = []) {
  let value = initial
  return { Get: () => value, Set: next => { value = next } }
}

test("a question takes priority over work; opening a failed chat hides its error", () => {
  const waiting = { ...root, busy: true, status: "waiting-question" }
  expect(activity(translate, [waiting], undefined, new Set())).toMatchObject({
    attention: "status.question", busy: false,
  })
  const failed = { ...root, status: "error" }
  expect(activity(translate, [failed], "root", new Set()).error).toBe(false)
  expect(activity(translate, [failed], undefined, new Set()).error).toBe(true)
})

test("a nested session starting during confirmation prevents deletion", async () => {
  const child = { ...root, id: "child", parentId: root.id }
  const sessions = [root, child]
  const requests = [], alerts = []
  const ctx = context({
    ...base,
    Sessions: { Get: () => root, List: () => sessions },
    Menu: { OpenAsync: () => "delete" },
    Dialog: {
      ConfirmAsync() {
        sessions.push({ ...child, id: "nested", parentId: child.id, busy: true })
        return true
      },
      AlertAsync: alert => alerts.push(alert.body),
    },
    Server: { EncodeUri: encodeURIComponent, RequestAsync: method => requests.push(method) },
  })
  await chatActions(ctx, memory(), chatPins(memory()), () => {})(root.id, {})
  expect(requests).toEqual([])
  expect(alerts).toEqual(["chat.running"])
})

test("pin order survives reloads, missing sessions and changes in activity", () => {
  const store = memory(["offline"])
  const pins = chatPins(store)
  pins.set("a", true)
  pins.set("b", true)
  pins.set("a", true)
  const chats = [{ id: "a", updated: 500 }, { id: "b", updated: 1 }]
  expect(pins.list(chats).map(s => s.id)).toEqual(["b", "a"])
  pins.move("b", "a", "after")
  expect(chatPins(store).list(chats.reverse()).map(s => s.id)).toEqual(["a", "b"])
  pins.move("a", "unknown", "before")
  pins.set("b", false)
  expect(store.Get()).toEqual(["a", "offline"])
})

test("pinning uses local state; only successful deletion clears the pin and unread flag", async () => {
  const pins = chatPins(memory())
  const unread = memory([root.id])
  let choice = "pin", success = false, requests = 0
  const action = chatActions(context({
    ...base,
    Sessions: { Get: () => root, List: () => [root] },
    Menu: { OpenAsync: () => choice },
    Dialog: { ConfirmAsync: () => true, AlertAsync() {} },
    Server: { EncodeUri: encodeURIComponent, RequestAsync: () => { requests++; return { ok: success } } },
  }), unread, pins, () => {})
  await action(root.id, {})
  expect(pins.has(root.id)).toBe(true)
  choice = "unpin"
  await action(root.id, {})
  expect(pins.has(root.id)).toBe(false)
  expect(requests).toBe(0)
  pins.set(root.id, true)
  choice = "delete"
  await action(root.id, {})
  expect(pins.has(root.id)).toBe(true)
  expect(unread.Get()).toEqual([root.id])
  success = true
  await action(root.id, {})
  expect(pins.has(root.id)).toBe(false)
  expect(unread.Get()).toEqual([])
})

test("closing a draft protects inactive tabs, attachments and drafts that became chats", async () => {
  const tab = { id: "draft", server: "local", kind: "draft", directory: "/one", active: false }
  let current = tab, empty = true, confirm = false, prompts = 0
  const closed = []
  const close = draftActions(context({
    ...base,
    Tabs: { List: () => [current], Close: id => closed.push(id) },
    Composer: { Active: () => true, Directory: () => tab.directory, IsEmpty: () => empty },
    Menu: { OpenAsync: () => "close" },
    Dialog: { ConfirmAsync: () => { prompts++; return confirm } },
  }))
  await close(tab, {})
  current = { ...tab, active: true }
  empty = false
  await close(tab, {})
  expect(prompts).toBe(2)
  expect(closed).toEqual([])
  confirm = true
  const pending = close(tab, {})
  await Promise.resolve()
  current = { ...tab, kind: "session", sessionId: root.id }
  await pending
  expect(closed).toEqual([])
  current = { ...tab, active: true }
  empty = true
  await close(tab, {})
  expect(prompts).toBe(3)
  expect(closed).toEqual([tab.id])
})

test("grouping folders with matching names preserves both paths and earlier chats", async () => {
  const previous = { id: "one", name: "One", directory: "/demo", folders: ["/demo"], previous: [] }
  let refs, updated
  const ctx = context({ ...base, App: {
    PluginDataDir: () => "/data",
    WriteDataFileAsync(_, data) {
      refs = JSON.parse(data).references
      return { ok: true }
    },
  } })
  const store = { Get: () => [previous], Version: () => 1, Set: items => updated = items[0] }
  await saveProject(ctx, store, 1, "One", "", "", ["/web/src", "/api/src"], previous)
  expect(refs.src.path).toBe("/web/src")
  expect(refs["src-2"].path).toBe("/api/src")
  expect(updated.previous).toEqual(["/demo"])
  expect(updated.id).toBe(previous.id)
})
