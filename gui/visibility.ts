import type { Project } from "./projects"

// SetOwner is only available to window plugins.
export function trackVisibility(ctx: WindowContext, projects: StoreValue<Project[]>) {
  const sessions = ctx.GetService("Sessions")
  const store = ctx.GetService("Store")
  const hidden = store.Value("hide-duplicates", true)
  const claimed = new Map<string, string>()
  const roots = new Set<string>()
  let stopped = false
  let visible = true
  let scheduled = false

  function release(id: string) {
    if (claimed.delete(id)) sessions.SetOwner(id)
  }
  function update(chat: Session) {
    if (stopped || chat.serverId !== "local") return
    if (chat.parentId || !roots.has(chat.directory)) {
      release(chat.id)
    } else if (!claimed.has(chat.id)) {
      claimed.set(chat.id, chat.directory)
      sessions.SetOwner(chat.id, { hideFromList: true })
    } else {
      claimed.set(chat.id, chat.directory)
    }
  }
  function sync() {
    roots.clear()
    if (!stopped && visible && hidden.Get()) {
      for (const project of projects.Get()) {
        roots.add(project.directory)
        for (const path of project.previous) roots.add(path)
      }
    }
    const obsolete: string[] = []
    claimed.forEach((path, id) => { if (!roots.has(path)) obsolete.push(id) })
    obsolete.forEach(release)
    if (roots.size) sessions.List({ server: "local" }).forEach(update)
  }
  ctx.Disposing.Connect(() => {
    stopped = true
    sync()
  })
  projects.Changed.Connect(sync)
  hidden.Changed.Connect(sync)
  sessions.Changed.Connect(update)
  sync()
  return {
    hidden,
    showProjects(value: boolean) {
      if (visible === value) return
      visible = value
      sync()
    },
    // Window restoration can populate the list without a Changed event.
    // Defer ownership changes until after the render pass.
    reconcile(chats: Session[]) {
      if (stopped || scheduled || !roots.size ||
          !chats.some(s => roots.has(s.directory) && claimed.get(s.id) !== s.directory)) return
      scheduled = true
      task.defer(() => {
        scheduled = false
        if (!stopped) sync()
      })
    },
  }
}
