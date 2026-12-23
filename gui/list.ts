import ui from "@opencode/ui"
import type { Project } from "./projects"
import type { ProjectIcons } from "./project-icons"

export const labelStyle = { size: 13, weight: 440, lineHeight: 16, tracking: -0.04, noWrap: true }

export function newestFirst(a: Session, b: Session) {
  return (b.updated || b.created || 0) - (a.updated || a.created || 0)
}

export function recentChats(chats: Session[], drafts: TabInfo[], projects: Project[], hideDuplicates: boolean) {
  const roots = new Set(projects.flatMap(p => [p.directory, ...p.previous]))
  return {
    drafts: drafts.filter(tab => !roots.has(tab.directory)),
    sessions: chats.filter(chat => !hideDuplicates || !roots.has(chat.directory)).sort(newestFirst),
  }
}

export function initial(name: string) {
  const first = Array.from(name.trim())[0] || "?"
  return Array.from(first.toUpperCase())[0]
}

export function picture(src: string, size: number, fallback: UiNode) {
  return ui.image({ src, w: size, h: size, radius: size / 4, fit: "contain", shrink: false }, fallback)
}

export function avatar(project: Project, icons: ProjectIcons) {
  if (project.icon) return ui.icon(project.icon, {
    size: 16, color: project.color ? ui.hex(project.color) : "icon-base",
  })
  const letter = ui.box({
    w: 16, h: 16, shrink: false, radius: 4, center: true, clip: true,
    gradient: ["surface-4", "surface-1"], border: "avatar-ring", borderWidth: 0.5,
  }, [ui.text(initial(project.name), {
    size: 11, lineHeight: 14, weight: "medium", color: project.color ? ui.hex(project.color) : "text-chrome",
  })])
  const src = icons.image(project)
  return src ? picture(src, 16, letter) : letter
}

export function sortedProjects(list: Project[], order: string, query: string, chats: Session[]) {
  const matches = list.filter(p => p.name.toLowerCase().includes(query))
  if (order === "name") {
    matches.sort((a, b) => {
      const x = a.name.toLowerCase(), y = b.name.toLowerCase()
      return x < y ? -1 : x > y ? 1 : 0
    })
  } else if (order === "recent") {
    const activity = new Map<string, number>()
    for (const chat of chats) activity.set(chat.directory,
      Math.max(activity.get(chat.directory) || 0, chat.updated || chat.created || 0))
    const latest = (p: Project) => [p.directory, ...p.previous]
      .reduce((time, path) => Math.max(time, activity.get(path) || 0), 0)
    matches.sort((a, b) => latest(b) - latest(a))
  }
  return matches
}
