import { translator } from "./i18n"
import ui from "@opencode/ui"
import { basename, saveProject } from "./projects"
import type { Project } from "./projects"
import { initial, picture } from "./list"
import { sourceFor, type ProjectIcons } from "./project-icons"
import { chooseFolders } from "./finder"
import { colorPicker } from "./palette"

const icons = [
  ["", "icon.initial"],
  ["folder", "icon.folder"], ["code", "icon.code"], ["globe", "icon.globe"], ["server", "icon.server"],
  ["cube", "icon.cube"], ["console", "icon.console"], ["branch", "icon.branch"], ["flask", "icon.flask"],
  ["brain", "icon.brain"], ["shield", "icon.shield"], ["monitor", "icon.monitor"], ["workspace", "icon.workspace"],
  ["github", "icon.github"], ["discord", "icon.discord"], ["terminal", "icon.terminal"], ["fork", "icon.fork"],
  ["branch-out", "icon.branch-out"], ["mcp", "icon.mcp"], ["extensions", "icon.extensions"], ["models", "icon.models"],
  ["cloud-upload", "icon.cloud-upload"], ["link", "icon.link"], ["lock", "icon.lock"], ["keyboard", "icon.keyboard"],
  ["code-lines", "icon.code-lines"], ["code-slash", "icon.code-slash"], ["window-analytics", "icon.window-analytics"], ["review", "icon.review"],
  ["file-document", "icon.file-document"], ["file-tree", "icon.file-tree"], ["archive", "icon.archive"], ["checklist", "icon.checklist"],
  ["task", "icon.task"], ["circle-check", "icon.circle-check"], ["clock", "icon.clock"], ["notifications", "icon.notifications"],
  ["graduation-cap", "icon.graduation-cap"], ["pencil-line", "icon.pencil-line"], ["outline-quote", "icon.outline-quote"], ["speech-bubble", "icon.speech-bubble"],
  ["comment", "icon.comment"], ["photo", "icon.photo"], ["outline-video", "icon.outline-video"], ["waveform", "icon.waveform"],
  ["appearance", "icon.appearance"], ["eye", "icon.eye"], ["glasses", "icon.glasses"], ["outline-cookie", "icon.outline-cookie"],
  ["settings-gear", "icon.settings-gear"], ["sliders", "icon.sliders"], ["magnifying-glass", "icon.magnifying-glass"], ["workspace-isolated", "icon.workspace-isolated"],
]
const colors = [
  ["#9099A8", "swatch.9099a8"], ["#508BFF", "swatch.508bff"], ["#22B8CE", "swatch.22b8ce"], ["#30B67A", "swatch.30b67a"],
  ["#D8A129", "swatch.d8a129"], ["#F18741", "swatch.f18741"], ["#EE6363", "swatch.ee6363"], ["#E463A8", "swatch.e463a8"],
  ["#AB7BF7", "swatch.ab7bf7"], ["#747CF1", "swatch.747cf1"],
]
const parent = (path: string) => path.slice(0, path.lastIndexOf("/")) || "/"
type Listing = { data: { path: string, type: string }[] }

export function projectEditor(ctx: WindowContext, projects: StoreValue<Project[]>, native: ProjectIcons) {
  const t = translator(ctx)
  const dialog = ctx.GetService("Dialog")
  const server = ctx.GetService("Server")
  const app = ctx.GetService("App")
  const home = app.PluginDataDir().match(/^\/Users\/[^/]+/)?.[0] || "/Users"
  const shortPath = (path: string) => home !== "/Users" && (path === home || path.startsWith(home + "/"))
    ? "~" + path.slice(home.length) : path
  const name = ctx.CreateEditor("")
  const filter = ctx.CreateEditor("")
  const changed = ctx.CreateSignal()
  let current: Project | undefined
  let folders: string[] = []
  let children: string[] = []
  let directory = home
  let icon = "", color = "", error = "", listingError = ""
  let source = "auto"
  const groupRoot = () => current && JSON.stringify(current.folders) === JSON.stringify(folders)
    ? current.directory : undefined
  const validSource = () => source === "initial" || source === groupRoot() || folders.includes(source) ? source : "auto"
  let revision = 0, generation = 0, request = 0
  let saving = false, loading = false, dropping = false, picking = false
  const pickColor = colorPicker(ctx, hex => { color = hex; changed.Fire() })
  const popover = ctx.GetService("Popover")
  function iconButton(view: View, symbol: string, title: string) {
    const selected = icon === symbol && (!!symbol || validSource() === "initial")
    return ui.box({ key: `icon-${symbol || "initial"}`, role: "button", label: title, help: title, focusable: true,
      center: true, w: 28, h: 28, radius: 6, hover: "surface-hover",
      fill: selected ? "surface-selected" : undefined,
      border: selected ? (color ? ui.hex(color) : "border-strong") : undefined, borderWidth: selected ? 1 : 0,
      onPress: view.Handler(() => {
        icon = symbol
        source = "initial"
        if (popover.IsOpen("project-icons")) popover.Close()
        changed.Fire()
      }),
    }, [symbol ? ui.icon(symbol, { size: 17, color: icon === symbol && color ? ui.hex(color) : "icon-base" })
      : ui.text(initial(name.Text() || t("project")), { size: 13, color: "text-chrome" })])
  }
  ctx.AddPopover({ id: "project-icons", title: t("icons"), width: 316, render(view) {
    return ui.row({ w: 316, pad: 8, wrap: true, gap: 2, radius: 11, fill: "surface-1", border: "border-base", borderWidth: 1 },
      icons.slice(13).map(([symbol, title]) => iconButton(view, symbol, t(title))))
  } })

  async function list(path: string) {
    const response = await server.RequestAsync<Listing>("GET",
      `/api/fs/list?path=${server.EncodeUri(path)}`, undefined, { server: "local" })
    if (!response.ok || !response.json?.data) throw new Error(t("folder.failed", { path }))
    return response.json.data.filter(entry => entry.type === "directory")
      .map(entry => `${path === "/" ? "" : path}/${basename(entry.path.replace(/\/+$/, ""))}`)
  }

  async function browse(path: string) {
    const token = ++request
    directory = path
    filter.SetText("")
    loading = true
    listingError = ""
    children = []
    changed.Fire()
    try {
      const entries = await list(path)
      if (token === request) children = entries.sort((a, b) => {
        const x = a.toLowerCase(), y = b.toLowerCase()
        return x < y ? -1 : x > y ? 1 : 0
      })
    } catch (reason) {
      if (token === request) listingError = String(reason).replace(/^Error: /, "")
    } finally {
      if (token === request) {
        loading = false
        changed.Fire()
      }
    }
  }

  function select(path: string, include: boolean) {
    if (saving) return
    if (include && !folders.includes(path)) {
      folders = [...folders, path]
      if (!name.Text().trim()) name.SetText(basename(path) || path)
    } else if (!include) {
      folders = folders.filter(folder => folder !== path)
    }
    error = ""
    changed.Fire()
  }

  async function finder() {
    if (saving || picking || dropping) return
    const token = generation
    picking = true
    changed.Fire()
    try {
      const paths = await chooseFolders(ctx, directory)
      if (token !== generation || !paths.length) return
      for (const path of paths) select(path, true)
      await browse(parent(paths[0]))
    } catch (reason) {
      if (token === generation) error = String(reason).replace(/^Error: /, "")
    } finally {
      if (token === generation) {
        picking = false
        changed.Fire()
      }
    }
  }

  async function drop(paths: string[]) {
    if (saving || dropping || picking) return
    const token = generation
    dropping = true
    changed.Fire()
    const rejected: string[] = []
    const parents = new Map<string, string[]>()
    for (const raw of paths) {
      const path = raw.replace(/\/+$/, "")
      const base = parent(path)
      try {
        if (!parents.has(base)) parents.set(base, await list(base))
        if (token !== generation) return
        if (parents.get(base)?.includes(path)) select(path, true)
        else rejected.push(basename(path))
      } catch {
        rejected.push(basename(path))
      }
    }
    if (token !== generation) return
    dropping = false
    error = rejected.length ? t("folder.rejected", { paths: rejected.join(", ") }) : ""
    changed.Fire()
  }

  function reset() {
    generation++
    request++
    saving = dropping = loading = picking = false
    error = listingError = ""
  }
  function close() {
    reset()
    dialog.Close()
  }
  async function save() {
    if (saving || dropping || picking || !folders.length || !name.Text().trim()) return
    const token = generation
    saving = true
    changed.Fire()
    try {
      await saveProject(ctx, projects, revision, name.Text().trim(), icon, color, folders, current, validSource())
      if (token === generation) close()
    } catch (reason) {
      if (token !== generation) return
      saving = false
      error = String(reason).replace(/^Error: /, "")
      changed.Fire()
    }
  }

  ctx.AddDialog({
    id: "project-editor", size: "x-large", radius: 14, onDismiss: reset,
    render(view) {
      const narrow = ctx.GetService("Layout").Narrow()
      return view.Memo("form", `${ctx.GetService("I18n").Locale().id}:${native.version()}:${generation}:${changed.Version()}:${name.Version()}:${filter.Version()}:${narrow}`, () => {
        const query = filter.Text().trim().toLowerCase()
        const entries = children.filter(path => basename(path).toLowerCase().includes(query))
        const locked = saving || picking || dropping
        const chosen = new Set(folders)
        const selectedCount = entries.filter(path => chosen.has(path)).length
        const label = (text: string) => ui.text(text, { size: 12, color: "text-faint", noWrap: true, fadeOut: true })
        const small = (key: string, symbol: string, text: string, action: () => void) =>
          ui.iconButton({ key, icon: symbol, label: text, help: text, size: "small",
            variant: "ghost-muted", disabled: saving, onPress: view.Handler(action) })
        const tint = color ? ui.hex(color) : "icon-base"
        const mode = validSource()
        const choices = native.choices(folders, groupRoot(), mode)
        const src = mode === "auto" ? choices[0]?.src : choices.find(item => item.path === mode)?.src
        const letter = ui.text(initial(name.Text() || t("project")), { size: 20, color: color ? ui.hex(color) : "text-chrome" })
        function choose(path: string) {
          icon = ""
          source = path
          changed.Fire()
        }
        const browser = ui.col({ key: "directories", minW: 0, minH: 0, grow: 3, shrink: true, gap: 6 }, [
          ui.row({ h: 28, align: "center", gap: 4 }, [
            small("up", "arrow-up", t("up"), () => browse(parent(directory))),
            ui.text(shortPath(directory), { grow: 1, minW: 0, noWrap: true, fadeOut: true,
              size: 13, weight: "medium", color: "text-chrome", help: directory }),
            small("home", "folder", t("home"), () => browse(home)),
          ]),
          ui.field({ key: "folder-search", w: "full", editor: filter, icon: "magnifying-glass",
            label: t("folder.search"), placeholder: t("folder.search"), clearable: !!filter.Text(),
            focusDown: `browse-${directory}`, disabled: locked }),
          !!entries.length && ui.row({ h: 24, align: "center", px: 6, gap: 6 }, [
            ui.checkbox({ key: "select-visible", text: query ? t("folder.matches") : t("folder.all"),
              checked: selectedCount === entries.length, indeterminate: selectedCount > 0 && selectedCount < entries.length,
              disabled: locked, onChange: view.Handler(() => {
                const include = selectedCount < entries.length
                if (include) {
                  folders = [...folders, ...entries.filter(path => !chosen.has(path))]
                  if (!name.Text().trim()) name.SetText(basename(directory) || basename(entries[0]))
                } else {
                  const visible = new Set(entries)
                  folders = folders.filter(path => !visible.has(path))
                }
                error = ""
                changed.Fire()
              }) }),
            ui.text(String(entries.length), { size: 12, color: "text-faint", tabular: true }),
          ]),
          ui.col({ key: `browse-${directory}`, w: "full", grow: 1, shrink: true, minH: 0, scrollY: true, clip: true, gap: 2 }, [
            loading && label(t("loading")),
            !loading && !entries.length && ui.text(listingError || (query ? t("folder.none") : t("folder.empty")),
              { size: 13, color: "text-muted", pad: 8, wrap: true }),
            ...entries.map(path => ui.row({ key: path, align: "center", shrink: false, h: 31, gap: 6,
              px: 6, w: "full", radius: 6, fill: chosen.has(path) ? "surface-selected" : undefined,
              hover: "surface-hover" }, [
              ui.checkbox({ key: `pick-${path}`, text: "", label: t("folder.pick", { name: basename(path) }), checked: chosen.has(path),
                disabled: locked, onChange: view.Handler(() => select(path, !chosen.has(path))) }),
              ui.row({ key: `browse-${path}`, role: "button", label: t("folder.open", { name: basename(path) }), help: path,
                focusable: true, grow: 1, minW: 0, h: 31, align: "center", gap: 8,
                onPress: view.Handler(() => browse(path)) }, [
                ui.icon("folder", { size: 16, color: chosen.has(path) ? "icon-strong" : "icon-weak" }),
                ui.text(basename(path), { grow: 1, minW: 0, noWrap: true, fadeOut: true, size: 13, color: "text-chrome" }),
                ui.icon("chevron-right", { size: 14, color: "icon-weak" }),
              ]),
            ])),
          ]),
        ])
        const selection = ui.col({ key: "selection", grow: 2, shrink: true, minW: 0, minH: 0, gap: 6 }, [
          ui.row({ h: 28, align: "center", gap: 6 }, [
            ui.text(t("selected"), { size: 13, weight: "medium", color: "text-chrome" }),
            ui.text(String(folders.length), { size: 12, tabular: true, color: "text-faint", grow: 1 }),
            !!folders.length && small("clear", "close", t("clear"), () => {
              if (!locked) { folders = []; error = ""; changed.Fire() }
            }),
          ]),
          folders.length ? ui.col({ key: "chosen", w: "full", grow: 1, shrink: true, minH: 0, scrollY: true, clip: true, gap: 3 },
            folders.map(path => ui.row({ key: `selected-${path}`, h: 44, shrink: false, align: "center", gap: 8,
              radius: 6, px: 4, hover: "surface-hover" }, [
              ui.icon("folder", { size: 16, color: tint }),
              ui.col({ minW: 0, grow: 1, help: path, gap: 2 }, [
                ui.text(basename(path) || path, { size: 13, color: "text-chrome", noWrap: true, fadeOut: true }),
                ui.text(shortPath(parent(path)), { size: 12, color: "text-faint", noWrap: true, fadeOut: true }),
              ]),
              small(`remove-${path}`, "close-small", t("folder.remove", { name: basename(path) }), () => select(path, false)),
            ]))) : ui.col({ w: "full", center: true, gap: 8, minH: 0, grow: 1, shrink: true }, [
              ui.icon("folder", { size: 26, color: "icon-weak" }),
              ui.text(t("folder.drop"), { size: 13, weight: "medium", color: "text-muted", textAlign: "center" }),
              label(t("folder.choose")),
            ]),
        ])
        return ui.frame({
          key: "editor", w: "full", h: "full", direction: "col", pad: narrow ? 12 : 20, gap: narrow ? 8 : 14,
          onFileDrop: view.Handler(event => drop(event.paths || [])),
        }, [
          ui.row({ align: "center", w: "full" }, [
            ui.text(current ? t("project.edit") : t("project.new"),
              { size: 18, weight: "semibold", color: "text-chrome", grow: 1 }),
            small("close", "close", t("close"), close),
          ]),
          ui.row({ w: "full", align: "center", gap: 10 }, [
            ui.box({ center: true, radius: 9, w: 38, h: 38, fill: "surface-2" },
              [icon ? ui.icon(icon, { size: 22, color: tint })
                : src ? picture(src, 30, letter) : letter]),
            ui.field({ key: "name", editor: name, label: t("project.name"), placeholder: t("project.name"),
              grow: 1, minW: 0, disabled: saving, onSubmit: view.Handler(save) }),
          ]),
          ui.row({ gap: 8, align: "center", w: "full", h: 30 }, [
            ui.box({ key: "icon-auto", role: "button", label: t("icons.auto"), help: t("icons.autoHelp"),
              focusable: true, h: 28, px: 10, center: true, radius: 6, hover: "surface-hover",
              fill: mode === "auto" ? "surface-selected" : undefined, borderWidth: 1,
              border: mode === "auto" ? "border-strong" : "border-weak",
              onPress: view.Handler(() => choose("auto")) }, [
              ui.text(t("icons.auto"), { size: 13, color: "text-chrome" }),
            ]),
            label(t(choices.length ? "icons.detected" : "icons.missing")),
            ui.row({ minW: 0, grow: 1, gap: 4, scrollX: true, clip: true, h: 30 }, choices.map(({ path, src }) =>
              ui.box({ key: `detected-${path}`, role: "button", label: t("icons.use", { path }), help: path,
                w: 28, h: 28, shrink: false, center: true, radius: 6, focusable: true, hover: "surface-hover",
                borderWidth: mode === path ? 1 : 0, border: mode === path ? "border-strong" : undefined,
                fill: mode === path ? "surface-selected" : undefined,
                onPress: view.Handler(() => choose(path)) }, [
                picture(src, 20, ui.icon("folder", { size: 16, color: "icon-weak" })),
              ]))),
          ]),
          ui.row({ gap: 10, align: "center", wrap: true, justify: "between", w: "full" }, [
            ui.row({ gap: 2, wrap: true, align: "center" }, [
              ...icons.slice(0, 13).map(([symbol, title]) => iconButton(view, symbol, t(title))),
              small("more-icons", "outline-dots", t("icons.more"), () =>
                popover.Toggle({ id: "project-icons", anchorKey: "more-icons", align: "center", gap: 6 })),
            ]),
            ui.row({ gap: 1, align: "center", wrap: true }, [
              ui.box({ key: "auto-color", role: "button", label: t("color.auto"), help: t("color.auto"), focusable: true,
                w: 24, h: 24, center: true, radius: 12, border: "border-strong", borderWidth: color ? 0 : 1,
                onPress: view.Handler(() => { color = ""; changed.Fire() }) },
                [ui.box({ w: 16, h: 16, radius: 8, gradient: ["text-chrome", "text-faint"] })]),
              ...colors.map(([value, title]) =>
              ui.box({ key: `color-${value}`, role: "button", label: t(title), help: t(title), focusable: true,
                w: 24, h: 24, center: true, radius: 12, cursor: "pointer",
                border: color === value ? ui.hex(value) : undefined, borderWidth: color === value ? 2 : 0,
                onPress: view.Handler(() => { color = value; changed.Fire() }),
              }, [ui.box({ w: 16, h: 16, radius: 8, center: true, fill: ui.hex(value) },
                [color === value && ui.icon("check", { size: 12, color: "text-on-accent" })])])),
              ui.box({ key: "custom-color", w: 24, h: 24, center: true, role: "button", focusable: true,
                label: t("color.custom"), help: t("color.hexHelp"), onPress: view.Handler(() => pickColor(color)) }, [
                ui.box({ w: 18, h: 18, radius: 9, center: true, angle: 115,
                  gradient: ["#FF6565", "#FFCA45", "#47CF93", "#4591FF", "#C561F7"] }, [
                  ui.box({ w: 12, h: 12, radius: 6, fill: color ? ui.hex(color) : "bg-base" }),
                ]),
              ]),
            ]),
          ]),
          ui.row({ align: "center", w: "full" }, [
            ui.text(t("folder.title"), { size: 14, color: "text-chrome", weight: "medium", grow: 1 }),
            ui.button({ key: "finder", text: t("finder.open"), icon: "folder", variant: "outline",
              disabled: locked, loading: picking, help: t("finder.hint"),
              onPress: view.Handler(finder) }),
          ]),
          ui.row({ key: "folder-panes", w: "full", grow: 1, minH: 0, shrink: true, pad: 10, gap: 10,
            radius: 10, border: "border-base", borderWidth: 1, fill: "bg-weak", clip: true }, [
            browser, ui.box({ w: 1, h: "full", fill: "border-weak" }), selection,
          ]),
          !!error && ui.text(error, { size: 12, color: "status-danger", wrap: true, maxLines: 2, help: error, role: "alert" }),
          ui.row({ w: "full", justify: "end", gap: 8 }, [
            ui.text(dropping ? t("folder.checking") : narrow ? "" : t("finder.tip"),
              { grow: 1, minW: 0, size: 12, color: "text-faint", noWrap: true, fadeOut: true }),
            ui.button({ key: "cancel", text: t("cancel"), variant: "ghost", disabled: saving, onPress: view.Handler(close) }),
            ui.button({ key: "save", text: current ? t("save") : t("project.create"), variant: "primary",
              disabled: !name.Text().trim() || !folders.length || locked,
              loading: saving, onPress: view.Handler(save) }),
          ]),
        ])
      })
    },
  })

  return (project?: Project) => {
    reset()
    current = project
    revision = projects.Version()
    name.SetText(project?.name || "")
    folders = project?.folders.slice() || []
    icon = project?.icon || ""
    source = sourceFor(project)
    color = project?.color || ""
    dialog.Open("project-editor")
    name.Focus()
    return browse(folders.length ? parent(folders[0]) : home)
  }
}
