import { translator, type Translate } from "./i18n"
export type Project = {
  id: string
  name: string
  directory: string
  folders: string[]
  previous: string[]
  icon?: string
  iconSource?: string
  color?: string
}

export function basename(path: string) {
  return path.split("/").pop() || path
}

function config(t: Translate, folders: string[]) {
  const references: Record<string, { path: string, description: string }> = {}
  for (const path of folders) {
    const base = basename(path).replace(/[\s,`\\/]+/g, "-") || "folder"
    let alias = base
    let i = 2
    while (alias in references) alias = `${base}-${i++}`
    references[alias] = { path, description: t("project.reference", { name: alias }) }
  }
  return JSON.stringify({ $schema: "https://opencode.ai/config.json", references }, null, 2) + "\n"
}

export async function saveProject(ctx: WindowContext, projects: StoreValue<Project[]>, version: number,
                                  name: string, icon: string, color: string, folders: string[], current?: Project,
                                  iconSource = "auto") {
  const t = translator(ctx)
  const app = ctx.GetService("App")
  const list = projects.Get()
  const checkVersion = () => {
    if (projects.Version() !== version) throw new Error(t("project.stale"))
  }
  checkVersion()
  if (!name || !folders.length) throw new Error(t("project.required"))
  if (list.some(p => p.id !== current?.id && p.name.toLowerCase() === name.toLowerCase()))
    throw new Error(t("project.duplicate"))
  if (folders.length === 1 && list.some(p => p.id !== current?.id && p.directory === folders[0]))
    throw new Error(t("project.used"))
  let project: Project
  if (current && JSON.stringify(current.folders) === JSON.stringify(folders)) {
    project = { ...current, name, icon, color }
  } else {
    const token = `${Date.now()}-${Math.floor(Math.random() * 1000000)}`
    let directory = folders[0]
    if (folders.length > 1) {
      // Use a new workspace so previous chats keep their original references.
      const relative = `groups/${token}`
      const result = await app.WriteDataFileAsync(`${relative}/opencode.json`, config(t, folders), { createDirs: true })
      if (!result.ok) throw new Error(result.error || t("project.failed"))
      directory = `${app.PluginDataDir()}/${relative}`
    }
    const previous = current ? [current.directory, ...current.previous].filter(path => path !== directory) : []
    project = { id: current?.id ?? token, directory, previous, name, folders, icon, color }
  }
  project.iconSource = iconSource
  checkVersion()
  projects.Set(current ? list.map(p => p.id === current.id ? project : p) : [project, ...list])
}

export function manager(ctx: WindowContext, edit: (project?: Project) => Promise<void>) {
  const t = translator(ctx)
  const dialog = ctx.GetService("Dialog")
  const menu = ctx.GetService("Menu")
  const store = ctx.GetService("Store")
  const projects = store.Value<Project[]>("projects", [])
  const sort = store.Value("order", "manual")
  const hidden = store.Value("hide-duplicates", true)
  const fullHeight = store.Value("full-height", true)

  async function chooseOrder() {
    const choice = await menu.OpenAsync({
      anchorKey: "sort", label: t("sort"), side: "top",
      items: [
        ...[["manual", t("sort.manual")], ["name", t("sort.name")], ["recent", t("sort.recent")]]
          .map(([id, title]) => ({ id, title, checked: sort.Get() === id })),
        { kind: "separator" },
        { id: "duplicates", title: t("sort.hide"), checked: hidden.Get() },
        { id: "full-height", title: t("sort.full"), checked: fullHeight.Get() },
      ],
    })
    if (choice === "duplicates") hidden.Set(!hidden.Get())
    else if (choice === "full-height") fullHeight.Set(!fullHeight.Get())
    else if (choice) sort.Set(choice)
  }

  function move(source: string | undefined, target: string, placement?: string) {
    if (!source || source === target || sort.Get() !== "manual") return
    const list = projects.Get().slice()
    const index = list.findIndex(p => p.id === source)
    if (index === -1) return
    const [item] = list.splice(index, 1)
    const to = list.findIndex(p => p.id === target)
    if (to === -1) return
    const after = placement === "after" || (placement !== "before" && index <= to)
    list.splice(to + (after ? 1 : 0), 0, item)
    projects.Set(list)
  }

  async function manage(id?: string) {
    if (!id) return edit()
    try {
      const version = projects.Version()
      const list = projects.Get().slice()
      const save = () => {
        if (projects.Version() !== version) throw new Error(t("project.retry"))
        projects.Set(list)
      }
      const index = list.findIndex(p => p.id === id)
      if (index < 0) return
      const current = list[index]
      const action = await menu.OpenAsync({
        anchorKey: `menu-${id}`, label: current.name, side: "top",
        items: [
          { id: "edit", title: t("project.editMenu"), icon: "edit" },
          { kind: "separator" },
          { id: "up", title: t("project.up"), enabled: sort.Get() === "manual" && index > 0 },
          { id: "down", title: t("project.down"), enabled: sort.Get() === "manual" && index < list.length - 1 },
          { kind: "separator" },
          { id: "remove", title: t("project.remove"), danger: true },
        ],
      })
      if (action === "edit") {
        const latest = projects.Get().find(p => p.id === id)
        if (latest) await edit(latest)
        return
      }
      if (action === "up" || action === "down") {
        if (sort.Get() !== "manual") return
        const dest = index + (action === "up" ? -1 : 1)
        if (dest < 0 || dest >= list.length) return
        list.splice(index, 1)
        list.splice(dest, 0, current)
      } else if (action === "remove") {
        if (!await dialog.ConfirmAsync({
          title: t("project.confirm", { name: current.name }), body: t("project.keep"),
          confirmLabel: t("remove"), cancelLabel: t("cancel"), destructive: true,
        })) return
        list.splice(index, 1)
      } else return
      save()
    } catch (error) {
      await dialog.AlertAsync({ title: t("project.notSaved"), body: String(error) })
    }
  }
  return { projects, manage, sort, chooseOrder, move, fullHeight }
}
