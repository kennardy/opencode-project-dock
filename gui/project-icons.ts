import type { Project } from "./projects"

type NativeProject = {
  canonical: string
  sandboxes?: string[]
  icon?: { override?: string, url?: string }
}

// Persist the choice of folder, never the image. An absent choice in old
// projects means auto unless the user already customized the initial.
export function sourceFor(project?: Pick<Project, "iconSource" | "icon" | "color">) {
  return project?.iconSource ?? (project?.icon || project?.color ? "initial" : "auto")
}

function embedded(value?: string) {
  return value && value.length <= 65536 &&
    /^data:image\/(?:svg\+xml|png|jpe?g|webp|x-icon|vnd\.microsoft\.icon);base64,/i.test(value)
    ? value : undefined
}

export function indexIcons(rows: NativeProject[]) {
  const map = new Map<string, string>()
  for (const row of rows) {
    const src = embedded(row.icon?.override) ?? embedded(row.icon?.url)
    if (!src) continue
    map.set(row.canonical, src)
    for (const path of row.sandboxes ?? []) if (!map.has(path)) map.set(path, src)
  }
  return map
}

export function sources(index: Map<string, string>, folders: string[], directory?: string, selected?: string) {
  const paths = directory ? [directory, ...folders] : folders
  const seen = new Map<string, string>()
  for (const path of paths) {
    const src = index.get(path)
    if (src && (!seen.has(src) || path === selected)) seen.set(src, path)
  }
  return Array.from(seen, ([src, path]) => ({ path, src }))
}

export function projectIcons(ctx: WindowContext) {
  const server = ctx.GetService("Server")
  const changed = ctx.CreateSignal()
  let index = new Map<string, string>()
  let disposed = false, loading = false, again = false
  let retry = false
  async function refresh() {
    if (disposed) return
    if (loading) { again = true; return }
    loading = true
    retry = true
    try {
      const response = await server.RequestAsync<NativeProject[]>("GET", "/api/project", undefined, { server: "local" })
      if (disposed || !response.ok || !Array.isArray(response.json)) return
      index = indexIcons(response.json)
      retry = false
      changed.Fire()
    } catch {
      // Keep the last good snapshot if the local server is reconnecting.
    } finally {
      loading = false
      if (again && !disposed) { again = false; task.defer(refresh) }
    }
  }
  ctx.Disposing.Connect(() => { disposed = true })
  ctx.FocusChanged.Connect(focused => {
    if (focused && retry && !loading) task.spawn(refresh)
  })
  server.OnEvent("project.updated", { server: "local" }).Connect(() => task.spawn(refresh))
  task.spawn(refresh)
  return {
    version: () => changed.Version(),
    choices: (folders: string[], directory?: string, selected?: string) => sources(index, folders, directory, selected),
    image(project: Project) {
      const source = sourceFor(project)
      if (project.icon || source === "initial") return
      if (source === "auto") return sources(index, project.folders, project.directory)[0]?.src
      if (source === project.directory || project.folders.includes(source)) return index.get(source)
    },
  }
}

export type ProjectIcons = ReturnType<typeof projectIcons>
