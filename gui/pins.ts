// Only store IDs. A window may temporarily know just part of the session list.
export function chatPins(store: StoreValue<string[]>) {
  function set(id: string, pinned: boolean) {
    const ids = store.Get()
    if (ids.includes(id) === pinned) return
    store.Set(pinned ? [id, ...ids] : ids.filter(value => value !== id))
  }

  function move(id: string, target: string, placement: string) {
    const ids = store.Get().slice()
    const from = ids.indexOf(id)
    if (id === target || from < 0 || !ids.includes(target)) return
    ids.splice(from, 1)
    ids.splice(ids.indexOf(target) + (placement === "after" ? 1 : 0), 0, id)
    store.Set(ids)
  }

  function list(chats: Session[]) {
    const ids = store.Get()
    if (!ids.length) return []
    const known = new Map(chats.map(chat => [chat.id, chat]))
    return ids.flatMap(id => {
      const chat = known.get(id)
      return chat ? [chat] : []
    })
  }

  return { set, move, list, has: (id: string) => store.Get().includes(id), version: () => store.Version() }
}

export type ChatPins = ReturnType<typeof chatPins>
