import { expect, test } from "bun:test"
import { activity } from "../gui/activity"
import { chatActions } from "../gui/chat-actions"
import { saveProject } from "../gui/projects"

const translate = (key: string) => key
const root = { id: "root", title: "Notes", serverId: "local", status: "idle" }
const base = { I18n: { T: translate } }
const context = services => ({ GetService: name => services[name] })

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
  await chatActions(ctx, {})(root.id, {})
  expect(requests).toEqual([])
  expect(alerts).toEqual(["chat.running"])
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
