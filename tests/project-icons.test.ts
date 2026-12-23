import { expect, test } from "bun:test"
import { indexIcons, projectIcons, sourceFor, sources } from "../gui/project-icons"

const first = "data:image/png;base64,AAAA"
const second = "data:image/svg+xml;base64,BBBB"
const rows = [
  { canonical: "/one", icon: { url: first }, sandboxes: ["/worktree"] },
  { canonical: "/two", icon: { url: first, override: second } },
  { canonical: "/three", icon: { url: "https://example.org/icon.png" } },
]

test("preserves existing manual choices and enables auto for untouched projects", () => {
  expect(sourceFor()).toBe("auto")
  expect(sourceFor({ icon: "", color: "" })).toBe("auto")
  expect(sourceFor({ color: "#FF0000" })).toBe("initial")
  expect(sourceFor({ icon: "cube" })).toBe("initial")
  expect(sourceFor({ iconSource: "auto", color: "#FF0000" })).toBe("auto")
})

test("uses exact local paths, honors overrides and keeps a selected duplicate source", () => {
  const index = indexIcons(rows)
  expect(sources(index, ["/one/app", "/three"])).toEqual([])
  expect(sources(index, ["/one", "/two", "/worktree"], "/two")).toEqual([
    { path: "/two", src: second }, { path: "/one", src: first },
  ])
  expect(sources(index, ["/one", "/worktree"], undefined, "/worktree")).toEqual([
    { path: "/worktree", src: first },
  ])
})

test("refreshes on local updates and never replaces a pinned icon with another folder", async () => {
  let update, pending, result = rows
  const services = {
    Server: {
      RequestAsync: async () => ({ ok: true, json: result }),
      OnEvent: () => ({ Connect: callback => { update = callback } }),
    },
  }
  const previous = globalThis.task
  globalThis.task = { spawn: fn => { pending = fn() } }
  try {
    const icons = projectIcons({
      GetService: key => services[key],
      CreateSignal: () => ({ Fire() {} }),
      Disposing: { Connect() {} }, FocusChanged: { Connect() {} },
    })
    await pending
    const group = { directory: "/group", folders: ["/one", "/two"] }
    const pinned = { ...group, iconSource: "/two" }
    expect(icons.image(group)).toBe(first)
    expect(icons.image(pinned)).toBe(second)
    expect(icons.image({ ...group, iconSource: "initial" })).toBeUndefined()
    expect(icons.image({ ...group, icon: "cube" })).toBeUndefined()
    result = rows.slice(0, 1)
    update()
    await pending
    expect(icons.image(pinned)).toBeUndefined()
    expect(icons.image(group)).toBe(first)
  } finally {
    globalThis.task = previous
  }
})
