import { translator } from "./i18n"
import ui from "@opencode/ui"
import type { Project } from "./projects"
import type { ProjectIcons } from "./project-icons"
import { avatar, labelStyle, sortedProjects } from "./list"

export function draftPicker(ctx: WindowContext, projects: StoreValue<Project[]>, sort: StoreValue<string>,
                            icons: ProjectIcons, add: () => void) {
  const t = translator(ctx)
  const tabs = ctx.GetService("Tabs")
  const composer = ctx.GetService("Composer")
  const dialog = ctx.GetService("Dialog")
  const search = ctx.CreateEditor("")
  const id = "draft-projects"

  // Match only the workspace root. A referenced folder can belong to
  // several projects at once.
  function draft() {
    const active = tabs.List().find(t => t.active)
    if (active?.server === "local" && active.kind === "draft" &&
        composer.Active() && composer.Directory() === active.directory) return active
  }

  async function select(project: Project) {
    const source = draft()
    if (!source) return
    dialog.Close()
    if (project.directory === source.directory) {
      composer.Focus()
      return
    }
    const text = composer.Text()
    if (!composer.IsEmpty()) {
      const proceed = await dialog.ConfirmAsync({
        title: t("picker.open", { name: project.name }),
        body: text ? t("draft.copy")
          : t("draft.keep"),
        confirmLabel: text ? t("draft.copyOpen") : t("open"), cancelLabel: t("cancel"),
      })
      if (!proceed) return
    }
    const current = draft()
    const target = projects.Get().find(p => p.id === project.id)
    if (current?.id !== source.id || current.directory !== source.directory || composer.Text() !== text ||
        target?.directory !== project.directory || target.name !== project.name) {
      return dialog.AlertAsync({ title: t("draft.changed"), body: t("draft.retry") })
    }
    const previous = tabs.List().map(t => t.id)
    const next = tabs.Open({ server: "local", directory: target.directory, focus: true })
    if (next) await task.wait()
    const opened = draft()
    if (!next || opened?.id !== next || opened.directory !== target.directory) {
      return dialog.AlertAsync({ title: t("draft.unverified"),
        body: t("picker.verify", { path: target.directory }) })
    }
    if (text) {
      if (previous.includes(next) || !composer.IsEmpty()) {
        return dialog.AlertAsync({ title: t("draft.original"), body: t("draft.exists") })
      }
      composer.SetText(text)
    }
    composer.Focus()
  }

  ctx.AddSlot({
    id, at: "composer.toolbar",
    render(view, props) {
      if (props.sessionId) return null
      const active = draft()
      if (!active) return null
      const project = projects.Get().find(p => p.directory === active.directory)
      const title = project?.name || t("picker")
      const open = view.Handler(() => {
        search.SetText("")
        dialog.Open(id)
        search.Focus()
      })
      const help = project ? `${t("picker")} · ${project.name}\n${project.folders.join("\n")}` : t("picker.help")
      if (ctx.GetService("Layout").Narrow()) return ui.iconButton({ key: "project-picker", label: title, help, icon: "folder",
        size: "small", variant: "ghost-muted", onPress: open })
      return ui.row({ key: "project-picker", role: "button", label: title, help, focusable: true,
        h: 26, maxW: 152, shrink: true, minW: 0, px: 6, gap: 5, align: "center",
        radius: 6, hover: "surface-hover", onPress: open }, [
        project ? avatar(project, icons) : ui.icon("folder", { size: 15, color: "text-muted" }),
        ui.text(title, { ...labelStyle, fadeOut: true, minW: 0, shrink: true, color: "text-muted" }),
        ui.icon("chevron-down", { size: 12, color: "text-faint" }),
      ])
    },
  })

  ctx.AddDialog({
    id, size: "tall", radius: 12,
    render(view) {
      const active = draft()
      const query = search.Text().trim().toLowerCase()
      const order = sort.Get()
      const chats = order === "recent" ? ctx.GetService("Sessions").List({ server: "local" })
        .filter(s => !s.parentId && s.serverId === "local") : []
      const matches = sortedProjects(projects.Get(), order, query, chats)
      return ui.col({ w: "full", minH: 0, shrink: true, pad: 10, gap: 6 }, [
        ui.row({ w: "full", align: "center", gap: 6 }, [
          ui.field({ editor: search, key: "picker-search", label: t("picker"), icon: "magnifying-glass",
            placeholder: t("picker.search"), grow: 1, minW: 0, clearable: !!query, focusDown: "picker-list",
            onSubmit: view.Handler(() => { if (matches.length === 1) return select(matches[0]) }) }),
          ui.iconButton({ key: "picker-close", icon: "close", label: t("close"), variant: "ghost-muted",
            onPress: view.Handler(() => dialog.Close()) }),
        ]),
        ui.col({ key: "picker-list", w: "full", minH: 0, shrink: true, scrollY: true, clip: true, gap: 2 },
          matches.length ? matches.map(p => {
            const selected = p.directory === active?.directory
            return ui.row({ key: `pick-project-${p.id}`, role: "button", focusable: true,
              label: p.name, help: [p.name, ...p.folders].join("\n"), w: "full", h: 34, shrink: false,
              px: 8, gap: 8, align: "center", radius: 6, hover: "surface-hover",
              fill: selected ? "surface-selected" : undefined, onPress: view.Handler(() => select(p)) }, [
              avatar(p, icons),
              ui.text(p.name, { ...labelStyle, color: "text-chrome", minW: 0, maxW: 300, fadeOut: true }),
              ui.text(p.folders.length === 1 ? p.directory : t("folders", { count: p.folders.length }), {
                ...labelStyle, color: "text-faint", grow: 1, minW: 0, fadeOut: true }),
              selected && ui.icon("check", { size: 15, color: "text-chrome" }),
            ])
          }) : [ui.text(t("projects.none"), { color: "text-muted", pad: 10 })]),
        ui.row({ key: "picker-add", w: "full", h: 32, align: "center", px: 8, gap: 8, radius: 6,
          role: "button", label: t("project.create"), focusable: true, hover: "surface-hover",
          onPress: view.Handler(() => { dialog.Close(); return add() }) }, [
          ui.icon("plus", { size: 16, color: "text-muted" }),
          ui.text(t("project.create"), { ...labelStyle, color: "text-muted" }),
        ]),
      ])
    },
  })
}
