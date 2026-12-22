import { translator } from "./i18n"
import ui from "@opencode/ui"

export function normalizeHex(input: string) {
  const raw = input.trim().replace(/^#/, "").toUpperCase()
  if (/^[0-9A-F]{3}$/.test(raw)) return "#" + raw.replace(/./g, "$&$&")
  return /^[0-9A-F]{6}$/.test(raw) ? "#" + raw : ""
}

// HSV components range from 0 to 1. Keep the last hue when switching to gray.
function hsv(color: string, lastHue: number) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16) / 255)
  const value = Math.max(r, g, b)
  const diff = value - Math.min(r, g, b)
  if (!diff) return [lastHue, 0, value]
  const sector = value === r ? (g - b) / diff : value === g ? 2 + (b - r) / diff : 4 + (r - g) / diff
  return [((sector + 6) % 6) / 6, diff / value, value]
}

function rgb(h: number, s: number, v: number) {
  return "#" + [5, 3, 1].map(n => {
    const k = (n + 6 * h) % 6
    const channel = v * (1 - s * Math.max(0, Math.min(k, 4 - k, 1)))
    return Math.round(channel * 255).toString(16).padStart(2, "0")
  }).join("").toUpperCase()
}

export function colorPicker(ctx: WindowContext, apply: (hex: string) => void) {
  const t = translator(ctx)
  const popover = ctx.GetService("Popover")
  const field = ctx.CreateEditor("")
  const id = "project-color"
  let hue = 0, saturation = 0, value = 0
  function set(h: number, s: number, v: number) {
    hue = h
    saturation = s
    value = v
    field.SetText(rgb(h, s, v))
  }
  field.Changed.Connect(input => {
    const hex = normalizeHex(input)
    if (hex && hex !== rgb(hue, saturation, value)) [hue, saturation, value] = hsv(hex, hue)
  })
  function accept() {
    const hex = normalizeHex(field.Text())
    if (!hex) return
    apply(hex)
    popover.Close()
  }
  ctx.AddPopover({
    id, title: t("color.custom"), width: 276,
    render(view) {
      const hex = normalizeHex(field.Text())
      const x = 5 + saturation * 246, y = 5 + (1 - value) * 124
      const clamp = (n: number) => Math.max(0, Math.min(1, n))
      const plane = (e: UiEvent) => set(hue, clamp(((e.nx ?? 0) * 256 - 5) / 246),
        1 - clamp(((e.ny ?? 0) * 134 - 5) / 124))
      const spectrum = (e: UiEvent) => set(clamp(((e.nx ?? 0) * 256 - 5) / 246), saturation, value)
      return ui.col({ w: 276, pad: 10, gap: 10, radius: 11, fill: "surface-1", border: "border-base", borderWidth: 1 }, [
        ui.canvas({ key: "sv", label: t("color.sv"), w: "full", h: 134, viewBox: [256, 134],
          onPointerDown: view.Handler(plane), onPointerMove: view.Handler(e => { if (e.buttons) plane(e) }),
          shapes: [
            { kind: "rect", rect: [0, 0, 256, 134], radius: 6, gradient: { kind: "linear", from: [5, 0], to: [251, 0],
              stops: [{ offset: 0, color: "#FFFFFF" }, { offset: 1, color: ui.hex(rgb(hue, 1, 1)) }] } },
            { kind: "rect", rect: [0, 0, 256, 134], radius: 6, gradient: { kind: "linear", from: [0, 5], to: [0, 129],
              stops: [{ offset: 0, color: "#00000000" }, { offset: 1, color: "#000000" }] } },
            { kind: "circle", center: [x, y], radius: 5, stroke: "#00000088", strokeWidth: 2 },
            { kind: "circle", center: [x, y], radius: 4, stroke: "#FFFFFF", strokeWidth: 2 },
          ] }),
        ui.canvas({ key: "hue", label: t("color.hue"), w: "full", h: 18, viewBox: [256, 18],
          onPointerDown: view.Handler(spectrum), onPointerMove: view.Handler(e => { if (e.buttons) spectrum(e) }),
          shapes: [
            { kind: "rect", rect: [0, 3, 256, 12], radius: 6, gradient: { kind: "linear", from: [5, 0], to: [251, 0],
              stops: [0, 1, 2, 3, 4, 5, 6].map(i => ({ offset: i / 6, color: ui.hex(rgb(i / 6, 1, 1)) })) } },
            { kind: "circle", center: [5 + hue * 246, 9], radius: 6, stroke: "#FFFFFF", strokeWidth: 2,
              fill: ui.hex(rgb(hue, 1, 1)) },
          ] }),
        ui.row({ gap: 8, w: "full", align: "center" }, [
          ui.box({ w: 26, h: 26, radius: 6, fill: ui.hex(hex || rgb(hue, saturation, value)), border: "border-base" }),
          ui.field({ key: "hex", label: t("color.hex"), editor: field, placeholder: "#RRGGBB", mono: true,
            grow: 1, minW: 0, invalid: !hex, onSubmit: view.Handler(accept) }),
          ui.button({ key: "apply-color", text: t("done"), variant: "primary", disabled: !hex, onPress: view.Handler(accept) }),
        ]),
      ])
    },
  })
  return (color: string) => {
    const hex = normalizeHex(color) || "#508BFF"
    ;[hue, saturation, value] = hsv(hex, 0)
    field.SetText(hex)
    popover.Open({ id, anchorKey: "custom-color", align: "end", gap: 6 })
  }
}
