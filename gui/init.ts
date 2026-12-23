import { translator } from "./i18n"
import plugin from "@opencode/plugin"
import ui from "@opencode/ui"
import { manager } from "./projects"
import { projectEditor } from "./editor"
import { trackVisibility } from "./visibility"
import { avatar, labelStyle, newestFirst, recentChats, sortedProjects } from "./list"
import { draftPicker } from "./picker"
import { activity, trackUnread } from "./activity"
import { listDrag, orderMotion } from "./order"
import { chatActions, draftActions } from "./chat-actions"
import { chatPins } from "./pins"
import { projectIcons } from "./project-icons"

const pageSize = 50

export default plugin.defineWindow((ctx) => {
  const t = translator(ctx)
  const { projects, manage, sort, chooseOrder, move, fullHeight } = manager(ctx, project => edit(project))
  const icons = projectIcons(ctx)
  const edit = projectEditor(ctx, projects, icons)
  const tabs = ctx.GetService("Tabs")
  const sessions = ctx.GetService("Sessions")
  const contracts = ctx.GetService("Contracts")
  const visibility = trackVisibility(ctx, projects)
  const unread = trackUnread(ctx)
  const draftMenu = draftActions(ctx)
  draftPicker(ctx, projects, sort, icons, () => manage())
  const expanded = ctx.GetService("Store").Value<string[]>("expanded", [])
  const search = ctx.CreateEditor("")
  const changed = ctx.CreateSignal()
  const motion = orderMotion(() => changed.Fire())
  const reorder = listDrag(motion, move)
  const pins = chatPins(ctx.GetService("Store").Value<string[]>("pinned", []))
  const pinMotion = orderMotion(() => changed.Fire())
  const pinDrag = listDrag(pinMotion, pins.move)
  let pinsOpen = true
  const chatMenu = chatActions(ctx, unread, pins, () => {
    pinsOpen = true
    changed.Fire()
  })
  let hoveredProject = ""
  let searching = false
  function showSearch(value: boolean) {
    searching = value
    if (value) {
      setVisible(true)
      search.Focus()
    } else {
      search.SetText("")
      search.Blur()
    }
    changed.Fire()
  }
  search.KeyPressed.Connect(key => {
    if (key === "Escape") {
      if (search.Text()) search.SetText("")
      else showSearch(false)
    }
  })
  let visible = true
  let recentOpen = true
  let recentLimit = pageSize
  let showAll: string[] = []
  function setVisible(value: boolean) {
    visible = value
    hoveredProject = ""
    visibility.showProjects(value)
    changed.Fire()
  }

  // Read the viewport without drawing an overlay. Sidebar slots have no window bounds.
  let height = 600
  ctx.AddSlot({
    id: "viewport", at: "window.overlay",
    render(_view, props) {
      if (props.height && props.height !== height) {
        height = props.height
        task.defer(() => changed.Fire())
      }
      return null
    },
  })

  function toggle(id: string, open: boolean) {
    const others = expanded.Get().filter(key => key !== id)
    expanded.Set(open ? [...others, id] : others)
  }

  ctx.AddSlot({
    id: "projects",
    at: "sidebar.section",
    render(view) {
      const footer = ["codex-pulse.footer", "openai-limits.footer"].reduce((total, key) =>
        total + (contracts.List<{ height: number }>(key)[0]?.height ?? 0), 0)
      const compact = footer > 0
      const rowHeight = compact ? 26 : 28
      const rowGap = compact ? 1 : 3
      const step = rowHeight + rowGap
      const maximize = fullHeight.Get()
      const list = projects.Get()
      const query = searching ? search.Text().trim().toLowerCase() : ""
      const order = sort.Get()
      const open = expanded.Get()
      const localTabs = tabs.List().filter(tab => tab.server === "local")
      const active = localTabs.find(tab => tab.active)
      const drafts = localTabs.filter(tab => !tab.sessionId)
      const chats = sessions.List({ server: "local" }).filter(s => !s.parentId && s.serverId === "local")
      const hideDuplicates = visibility.hidden.Get()
      visibility.reconcile(chats)
      const version = JSON.stringify([
        ctx.GetService("I18n").Locale().id, icons.version(), projects.Version(), expanded.Version(), changed.Version(), active?.id, active?.sessionId, active?.directory,
        search.Version(), sort.Version(), unread.Version(), pins.version(), height, footer, maximize, view.reducedMotion, hideDuplicates,
        drafts.map(t => [t.id, t.directory]), chats.map(s => [s.id, s.title, s.directory, s.busy, s.status, s.updated, s.created]),
      ])
      return view.Memo("projects", version, () => {
        function button(key: string, label: string, icon: string, action: () => void) {
          return ui.iconButton({
            key, label, help: label, icon, size: "small", variant: "ghost-muted",
            menuTrigger: key.startsWith("menu-"), onPress: view.Handler(action),
          })
        }
        const pendingRead = new Set(unread.Get())
        const pinned = pins.list(chats)
        const pinnedIds = new Set(pinned.map(s => s.id))
        function indicators(key: string, state: ReturnType<typeof activity>) {
          const { attention, error, busy, fresh } = state
          return [
            (attention || error) && ui.box({
              key: `${attention ? "attention" : "error"}-${key}`, role: "status",
              w: 7, h: 7, radius: 3.5, shrink: false, fill: attention ? "status-warning" : "status-danger",
              label: state.label, help: state.label,
            }),
            busy && ui.box({ key: `busy-${key}`, w: 14, h: 14, shrink: false, role: "status",
              label: t("status.busy"), help: t("status.running") }, [
              // Desktop allows up to 16 animations per SVG.
              ui.icon("soft-radar-outer", { size: 14, color: "text-chrome" }),
              ui.icon("soft-radar-inner", { size: 14, color: "text-chrome", pin: { top: 0, left: 0 } }),
            ]),
            fresh && ui.box({ key: `unread-${key}`, w: 7, h: 7, radius: 4, shrink: false, fill: "status-info",
              label: t("status.reply"), help: t("status.unread") }),
          ]
        }
        function chatRow(key: string, title: string, selected: boolean, action: () => void, chat?: Session, draft?: TabInfo) {
          const state = activity(t, chat ? [chat] : [], active?.sessionId, pendingRead)
          return ui.frame({
            direction: "row",
            onContextMenu: chat ? view.Handler(event => chatMenu(chat.id, event))
              : draft ? view.Handler(event => draftMenu(draft, event)) : undefined,
            key, role: "button", label: title + (state.label ? ` · ${state.label}` : ""),
            help: draft ? `${title}\n${draft.directory}` : title, focusable: true,
            w: "full", h: 28, px: 8, gap: 6, radius: 6, align: "center", shrink: false, hoverGroup: true,
            fill: selected ? "surface-press" : undefined, hover: "surface-hover",
            press: "surface-press", onPress: view.Handler(action),
          }, [
            chat && pinnedIds.has(chat.id) && !key.startsWith("pinned-") &&
              ui.icon("dock-pin", { size: 13, color: "text-faint" }),
            ui.text(title, { ...labelStyle, fadeOut: true, minW: 0, grow: 1,
              color: selected ? "text-chrome" : "text-muted", hoverGroupColor: "text-chrome" }),
            ...indicators(key, state),
          ])
        }
        function sessionRow(chat: Session, prefix: string) {
          return chatRow(`${prefix}-${chat.id}`, chat.title || t("chat.new"), active?.sessionId === chat.id, () => {
            tabs.Open({ server: "local", sessionId: chat.id, focus: true })
          }, chat)
        }
        const rows: UiNode[] = []
        const matches = sortedProjects(list, order, query, chats)
        const manual = order === "manual"
        const { source: dragging, gap } = motion.current()
        const source = manual ? matches.findIndex(p => p.id === dragging) : -1
        const reduced = view.reducedMotion
        function pinnedList(height: number) {
          const sizes = pinned.map(() => 31)
          const drag = pinMotion.current()
          const from = pinned.findIndex(chat => chat.id === drag.source)
          return ui.col({
            key: "pin-list", role: "list", label: t("pins.title"), w: "full", h: height,
            scrollY: true, clip: true, shrink: false, mb: 7,
            onDrag: view.Handler(e => pinDrag.drag(e, pinned, sizes, 31, reduced)),
            onScroll: view.Handler(e => pinDrag.scroll(e.y ?? 0, pinned, sizes, 31, reduced)),
          }, pinned.map((chat, index) => {
            const before = drag.gap === index && index <= from
            const after = drag.gap === index + 1 && index >= from
            return ui.box({ key: `pin-slot-${chat.id}`, w: "full", h: 31, shrink: false }, [
              ui.row({ w: "full", h: 28, pl: 4, align: "center",
                offset: { y: pinMotion.offset(chat.id) }, opacity: pinMotion.opacity(chat.id) }, [
                ui.frame({ direction: "row", key: `pin-handle-${chat.id}`, w: 24, h: 28, shrink: false,
                  align: "center", justify: "center", cursor: drag.source ? "grabbing" : "grab",
                  label: t("pins.move", { title: chat.title || t("chat.new") }), help: t("drag"),
                  onContextMenu: view.Handler(e => chatMenu(chat.id, e)),
                }, [ui.icon("dock-pin", { size: 15, color: "text-muted" })]),
                ui.box({ grow: 1, minW: 0, h: 28 }, [sessionRow(chat, "pinned")]),
              ]),
              from >= 0 && (before || after) && ui.box({
                key: `pin-insert-${drag.gap}`, pin: { left: 4, right: 0, top: before ? 0 : 29 },
                h: 2, radius: 1, fill: "accent", raise: true,
              }),
            ])
          }))
        }
        const heights: number[] = []
        function append(index: number, row: UiNode, history?: UiNode, extra = 0) {
          if (!manual) {
            rows.push(row)
            if (history) rows.push(history)
            return
          }
          const target = matches[index]
          const height = step + extra
          heights.push(height)
          const beforeRow = gap === index && gap <= source
          const afterRow = gap === index + 1 && gap > source
          rows.push(ui.box({ key: `drop-${target.id}`, w: "full", h: height, shrink: false }, [
            ui.col({ key: `body-${target.id}`, w: "full", h: height, gap: rowGap,
              offset: { y: motion.offset(target.id) }, opacity: motion.opacity(target.id) }, [row, history]),
            source >= 0 && (beforeRow || afterRow) && ui.box({
              key: `insert-${gap}`, pin: { left: 0, right: 0, top: beforeRow ? (index ? -3 : -1) : height - 3 },
              h: 6, raise: true, enter: reduced ? "none" : "fade spring:0.1",
            }, [
              ui.box({ pin: { left: 3, right: 0, top: 2 }, h: 2, radius: 1, fill: "accent" }),
              ui.box({ pin: { top: 0, left: 0 }, w: 6, h: 6, radius: 3, fill: "accent" }),
              ui.row({ pin: { right: 5, top: beforeRow ? 6 : -24 }, h: 24, px: 8, maxW: 146,
                radius: 5, align: "center", fill: "surface-2", border: "border-base", borderWidth: 1 }, [
                ui.text(matches[source].name, { ...labelStyle, color: "text-chrome", minW: 0, fadeOut: true }),
              ]),
            ]),
          ]))
        }
        let contentHeight = matches.length * step
        if (visible) for (const [index, project] of matches.entries()) {
          const { id, name, directory, folders } = project
          const unfolded = open.includes(id) && index !== source
          const owns = (path: string) => path === directory ||
            (project.previous.includes(path) && !list.some(other => other.directory === path))
          const selected = active && owns(active.directory)
          const history = chats.filter(chat => owns(chat.directory))
          const state = activity(t, history, active?.sessionId, pendingRead)
          const hovered = !dragging && hoveredProject === id
          const start = () => {
            toggle(id, true)
            tabs.Open({ server: "local", directory, focus: true })
          }
          const row = ui.row({
            key: `project-${id}`, w: "full", h: rowHeight, shrink: false, align: "center", radius: 6,
            hoverGroup: true, hover: "surface-hover", pr: 2, pl: order === "manual" ? 4 : 0,
            onHover: view.Handler(event => {
              if (!event.entered && hoveredProject !== id) return
              hoveredProject = event.entered ? id : ""
              changed.Fire()
            }),
            fill: selected && !unfolded ? "surface-press" : undefined,
          }, [
            manual && ui.box({
              w: 24, h: rowHeight, key: `drag-${id}`,
              cursor: dragging ? "grabbing" : "grab", label: t("project.move", { name }), help: dragging ? undefined : t("drag"),
            }, [ui.box({ center: true, w: 24, h: rowHeight }, [
              avatar(project, icons),
              ui.box({ key: `handle-${id}`, pin: { top: (rowHeight - 20) / 2, left: 2 }, w: 20, h: 20, center: true,
                revealOnHover: true, radius: 5, fill: "surface-1" }, [
                ui.canvas({ w: 14, h: 16, viewBox: [14, 16], shapes: [0, 1, 2, 3, 4, 5].map(i => ({
                  kind: "circle", center: [5 + (i % 2) * 4, 4 + Math.floor(i / 2) * 4], radius: 1.15, fill: "text-muted",
                })) }),
              ]),
            ])]),
            ui.row({
              key: `toggle-${id}`, role: "button", label: name + (state.label ? ` · ${state.label}` : ""), focusable: true,
              help: [name, ...folders].join("\n"), grow: 1, minW: 0, h: rowHeight, pl: order === "manual" ? 4 : 8, gap: 8,
              // Reserve button space only while the buttons are visible.
              align: "center", radius: 6, mr: hovered ? 2 * 24 + 4 : state.label ? 6 : 0,
              onPress: view.Handler(() => toggle(id, !unfolded)),
            }, [
              order !== "manual" && avatar(project, icons),
              ui.text(name, { ...labelStyle, key: hovered ? "short" : "full", minW: 0, grow: 1, fadeOut: true,
                hoverGroupColor: "text-muted", color: selected && !unfolded ? "text-chrome" : "text-faint" }),
              ...indicators(`project-${id}`, state),
            ]),
            ui.row({ pin: { top: (rowHeight - 24) / 2, right: 2 }, opacity: hovered ? 1 : 0,
              align: "center", fill: "surface-1", radius: 5 }, [
              button(`menu-${id}`, t("project.manage", { name }), "outline-dots", () => manage(id)),
              button(`new-${id}`, t("project.chat", { name }), "plus", start),
            ]),
          ])
          if (!unfolded) {
            append(index, row)
            continue
          }
          const children: UiNode[] = []
          const pending = drafts.filter(tab => owns(tab.directory))
          history.sort(newestFirst)
          for (const tab of pending)
            children.push(chatRow(`draft-${tab.id}`, t("chat.new"), tab.active, () => tabs.Focus(tab.id), undefined, tab))
          if (!history.length && !pending.length)
            children.push(chatRow(`empty-${id}`, t("chat.start"), false, start))
          const all = showAll.includes(id)
          for (const chat of all ? history : history.slice(0, 5)) children.push(sessionRow(chat, "chat"))
          if (history.length > 5) {
            children.push(chatRow(`more-${id}`, all ? t("chat.less") : t("chat.all", { total: history.length }), false, () => {
              showAll = all ? showAll.filter(item => item !== id) : [...showAll, id]
              changed.Fire()
            }))
          }
          const groupHeight = children.length * 31 - 3
          const extra = groupHeight + 15 + rowGap
          contentHeight += extra
          append(index, row, ui.col({ key: `chats-${id}`, w: "full", h: groupHeight, pl: 24, gap: 3,
            mb: manual ? 0 : 15, shrink: false }, [
            ui.box({ key: `rail-${id}`, pin: { left: 15.5, top: 1 }, w: 1, h: groupHeight - 6, fill: "border-weak" }),
            ...children,
          ]), extra)
        }
        const recent = recentChats(hideDuplicates ? chats.filter(chat => !pinnedIds.has(chat.id)) : chats,
          drafts, list, hideDuplicates)
        const page = recent.sessions.slice(0, recentLimit)
        const hasMore = page.length < recent.sessions.length
        const count = recent.drafts.length + page.length + (hasMore ? 1 : 0)
        const showRecent = count > 0 && recentOpen
        // Desktop 2.6.7: navigation (189), gap above tabs (20), bottom inset (10).
        // Reserve the optional usage card and its top inset without touching the tabs.
        const panelHeight = height - 189 - 20 - 10 - (compact ? footer + 10 : 0)
        const showPins = pinned.length > 0 && pinsOpen
        const full = maximize && (visible || showRecent || showPins) && panelHeight >= 210
        const available = full ? panelHeight - (compact ? 8 : 18) - 31 - (visible && searching ? 29 : 0)
          : height - 427 - (searching ? 34 : 0) - (compact ? footer + 31 : 0)
        const space = Math.floor(available) - (count ? 38 : 0)
        const pinRows = showPins ? Math.min(pinned.length, Math.max(1, Math.min(5, Math.floor((space - 38) / 93)))) : 0
        const pinHeight = pinRows * 31
        const room = space - (pinned.length ? 31 : 0) - (showPins ? pinHeight + 7 : 0)
        const capacity = visible ? Math.min(8, Math.round(room / (3 * 31))) : Math.floor(room / 31)
        const recentRows = showRecent ? Math.min(count, Math.max(1, capacity)) : 0
        const minimum = pinned.length ? step : compact ? 2 * step : 60
        const remaining = Math.max(minimum, room - recentRows * 31)
        const listHeight = visible ? Math.min(Math.max(31, list.length * step, contentHeight),
          compact ? Math.floor(remaining / step) * step : remaining) : 0
        const recentHeight = full ? Math.min(count, Math.max(1, Math.floor((room - listHeight) / 31))) * 31 : recentRows * 31
        return ui.col({ w: "full", h: full ? panelHeight : undefined, pt: compact ? 6 : 10, pb: compact ? 2 : 8, clip: true }, [
          pinned.length > 0 && ui.row({
            key: "toggle-pinned", role: "button", label: t(pinsOpen ? "pins.collapse" : "pins.expand"),
            w: "full", h: 28, mb: 3, pl: 8, gap: 6, radius: 6, align: "center", hover: "surface-hover",
            focusable: true, hoverGroup: true,
            onPress: view.Handler(() => { pinsOpen = !pinsOpen; changed.Fire() }),
          }, [
            ui.text(t("pins.title"), { ...labelStyle, color: "text-faint", hoverGroupColor: "text-muted" }),
            ui.text(String(pinned.length), { size: 12, color: "text-faint", tabular: true }),
            ui.icon(pinsOpen ? "chevron-down" : "chevron-right", { size: 12, color: "text-faint", revealOnHover: pinsOpen }),
          ]),
          showPins && pinnedList(pinHeight),
          ui.row({ w: "full", h: 28, mb: 3, pr: 2, align: "center" }, [
            ui.row({
              key: "toggle", grow: 1, minW: 0, h: 28, pl: 8, gap: 6, align: "center",
              radius: 6, hover: "surface-hover", focusable: true, hoverGroup: true,
              role: "button", label: visible ? t("projects.collapse") : t("projects.expand"),
              onPress: view.Handler(() => setVisible(!visible)),
            }, [
              ui.text(t("projects"), { ...labelStyle, color: "text-faint", hoverGroupColor: "text-muted", minW: 0, fadeOut: true }),
              ui.text(query ? `${matches.length}/${list.length}` : String(list.length),
                { size: 12, color: "text-faint", tabular: true }),
              ui.icon(visible ? "chevron-down" : "chevron-right", { size: 12, color: "text-faint", revealOnHover: visible }),
            ]),
            button("search", searching ? t("search.close") : t("search"), "magnifying-glass",
              () => showSearch(!searching)),
            button("sort", t("sort"), "sliders", chooseOrder),
            button("add", t("project.create"), "plus", () => {
              setVisible(true)
              showSearch(false)
              return manage()
            }),
          ]),
          visible && searching && ui.field({
            key: "project-search", editor: search, w: "full", size: "small", mb: 5,
            icon: "magnifying-glass", label: t("search.name"), placeholder: t("search"),
            clearable: !!search.Text(), keys: ["Escape"], focusDown: "project-list",
          }),
          visible && ui.col({
            key: "project-list", role: "list", label: t("projects"), w: "full",
            h: listHeight,
            gap: manual ? 0 : rowGap,
            onDrag: manual ? view.Handler(e => reorder.drag(e, matches, heights, step, reduced)) : undefined,
            onScroll: view.Handler(e => reorder.scroll(e.y ?? 0, matches, heights, step, reduced)),
            onHover: view.Handler(e => {
              if (!e.entered && hoveredProject) { hoveredProject = ""; changed.Fire() }
            }),
            shrink: true, minH: 0, scrollY: true, clip: true,
          }, rows.length ? rows : [ui.text(query ? t("projects.none") : t("projects.add"),
            { color: "text-weak", size: 12, px: 6, py: 8 })]),
          count > 0 && ui.row({
            key: "toggle-recent", w: "full", mt: 10, h: 28, pl: 8, gap: 6, align: "center",
            radius: 6, hover: "surface-hover", focusable: true, hoverGroup: true, role: "button",
            label: recentOpen ? t("recent.collapse") : t("recent.expand"),
            onPress: view.Handler(() => { recentOpen = !recentOpen; changed.Fire() }),
          }, [
            ui.text(t("recent"), { ...labelStyle, color: "text-faint", hoverGroupColor: "text-muted" }),
            ui.icon(recentOpen ? "chevron-down" : "chevron-right",
              { size: 12, color: "text-faint", revealOnHover: recentOpen }),
          ]),
          showRecent && ui.col({
            key: "recent-list", role: "list", label: t("recent.chats"), w: "full", mt: 3,
            h: recentHeight - 3, gap: 3, scrollY: true, clip: true, shrink: false,
          }, [
            ...recent.drafts.map(tab => chatRow(`recent-draft-${tab.id}`, t("chat.new"), tab.active,
              () => tabs.Focus(tab.id), undefined, tab)),
            ...page.map(chat => sessionRow(chat, "recent")),
            hasMore && chatRow("more-recent-chats", t("more"), false, () => {
              recentLimit += pageSize
              changed.Fire()
            }),
          ]),
        ])
      })
    },
  })
})
