import type { Project } from "./projects"

// Measure the gesture against the scroll viewport so child controls never
// interrupt it. Use the original row bounds, before any animation offsets.
export function projectDrag(motion: ReturnType<typeof orderMotion>,
                            move: (source: string, target: string, placement: string) => void) {
  let scroll = 0
  let held = ""
  let last: UiEvent | undefined

  function drag(event: UiEvent, list: Project[], heights: number[], step: number, reduced: boolean) {
    const x = event.x ?? -1, y = event.y ?? -1
    let top = 0
    if (event.phase === "down") {
      held = ""
      last = undefined
      if (x < 4 || x >= 28) return
      const position = y + scroll
      for (let i = 0; i < list.length; i++) {
        if (position >= top && position < top + step) {
          held = list[i].id
          break
        }
        top += heights[i]
      }
      return
    }
    if (!held) return
    const from = list.findIndex(item => item.id === held)
    const up = event.phase === "up"
    if (event.cancelled || from < 0 || (!motion.current().source && Math.abs(event.dy ?? 0) < 4)) {
      if (up || event.cancelled || from < 0) {
        held = ""
        last = undefined
        motion.preview(list, reduced)
      }
      return
    }
    last = event
    let gap = -1
    // Desktop clamps fx and fy to [0, 1] outside the window.
    if (x >= 0 && y >= 0 && (event.fx ?? 0) < 1 && (event.fy ?? 0) < 1) {
      for (let i = 0; i < list.length; i++) {
        const height = i === from ? step : heights[i]
        const local = y + scroll - top
        if (local < height) {
          const after = i === from ? local >= step / 2 : i > from ? local >= step / 4 : local > step * .75
          gap = i + (after ? 1 : 0)
          break
        }
        top += height
      }
      if (gap < 0) gap = list.length
    }
    if (!up) {
      motion.preview(list, reduced, held, gap)
      return
    }
    const source = held
    held = ""
    last = undefined
    const changed = gap >= 0 && gap !== from && gap !== from + 1
    motion.preview(list, reduced, "", -1, changed && gap === motion.current().gap, step)
    if (changed) {
      if (gap < from) move(source, list[gap].id, "before")
      else move(source, list[gap - 1].id, "after")
    }
  }
  return {
    drag,
    scroll(y: number, list: Project[], heights: number[], step: number, reduced: boolean) {
      scroll = y
      if (last) drag(last, list, heights, step, reduced)
    },
  }
}

// Move the content inside each fixed row. On reversal, resume from the
// current offsets using the Desktop frame clock.
export function orderMotion(redraw: () => void) {
  let source = "", gap = -1
  let landing = "", opacity = 1
  const offsets = new Map<string, number>()
  let run = 0

  function preview(list: Project[], reduced: boolean, id = "", at = -1, commit = false, step = 31) {
    if (source === id && gap === at) return
    const token = ++run
    const shifts = new Map<string, number>()
    const from = list.findIndex(p => p.id === (commit ? source : id))
    const end = commit ? gap : at
    if (from >= 0 && end >= 0) {
      for (let i = Math.min(from, end); i < Math.max(from, end); i++) {
        if (i === from) continue
        const key = list[i].id
        const direction = from < end ? -1 : 1
        if (commit) offsets.set(key, (offsets.get(key) || 0) - direction * step)
        else shifts.set(key, direction * 7)
      }
    }
    landing = commit && !reduced ? source : ""
    opacity = landing ? 0 : 1
    source = id
    gap = at
    if (reduced) {
      offsets.clear()
      shifts.forEach((value, key) => offsets.set(key, value))
    }
    redraw()
    if (reduced || (!offsets.size && !shifts.size)) return
    const initial = new Map(offsets)
    const keys = new Set([...initial.keys(), ...shifts.keys()])
    task.spawn(async () => {
      let t = 0
      while (t < 1) {
        const elapsed = await task.wait()
        if (run !== token) return
        t = Math.min(1, t + Math.min(elapsed || 1 / 60, 1 / 30) / (commit ? 0.18 : 0.12))
        opacity = Math.min(1, t * 2)
        for (const key of keys) {
          const target = shifts.get(key) || 0
          const value = target + ((initial.get(key) || 0) - target) * (1 - t) ** 3
          if (value) offsets.set(key, value)
          else offsets.delete(key)
        }
        redraw()
      }
    })
  }
  return {
    preview,
    current: () => ({ source, gap }),
    offset: (id: string) => offsets.get(id) || 0,
    opacity: (id: string) => id === source ? 0.38 : id === landing ? opacity : 1,
  }
}
