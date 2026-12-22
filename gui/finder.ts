import { translator } from "./i18n"
// Pass folder paths and translated labels as data, never as script source.
const picker = `
ObjC.import("AppKit")
function run(argv) {
  const app = $.NSApplication.sharedApplication
  app.setActivationPolicy($.NSApplicationActivationPolicyAccessory)
  const panel = $.NSOpenPanel.openPanel
  panel.canChooseFiles = false
  panel.canChooseDirectories = true
  panel.allowsMultipleSelection = true
  panel.prompt = argv[1]
  panel.message = argv[2]
  panel.directoryURL = $.NSURL.fileURLWithPath(argv[0])
  app.activateIgnoringOtherApps(true)
  if (panel.runModal !== $.NSModalResponseOK) return "[]"
  const paths = []
  const urls = panel.URLs
  for (let i = 0; i < urls.count; ++i) paths.push(ObjC.unwrap(urls.objectAtIndex(i).path))
  return JSON.stringify(paths)
}`

export async function chooseFolders(ctx: WindowContext, directory: string): Promise<string[]> {
  const t = translator(ctx)
  const result = await ctx.GetService("Process").RunAsync({
    program: "/usr/bin/osascript", args: ["-l", "JavaScript", "-e", picker, directory, t("add"), t("finder.message")],
  })
  if (!result.ok) throw new Error(t("finder.failed"))
  const paths: unknown = JSON.parse(result.stdout)
  if (!Array.isArray(paths) || !paths.every(path => typeof path === "string" && path.startsWith("/")))
    throw new Error(t("finder.invalid"))
  return [...new Set(paths.map(path => path.replace(/\/+$/, "") || "/"))]
}
