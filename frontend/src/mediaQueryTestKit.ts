let viewportWidth = 390
const lists = new Map<string, FakeMediaQueryList>()

class FakeMediaQueryList extends EventTarget implements MediaQueryList {
  readonly media: string
  onchange: MediaQueryList['onchange'] = null

  constructor(media: string) {
    super()
    this.media = media
  }

  get matches(): boolean {
    const minWidth = /\(min-width:\s*(\d+)px\)/.exec(this.media)
    return minWidth !== null && viewportWidth >= Number(minWidth[1])
  }

  addListener(): void {}

  removeListener(): void {}
}

export function installFakeMatchMedia() {
  window.matchMedia = (media: string) => {
    const list = lists.get(media) ?? new FakeMediaQueryList(media)
    lists.set(media, list)
    return list
  }
}

export function setViewportWidth(width: number) {
  viewportWidth = width
  for (const list of lists.values()) list.dispatchEvent(new Event('change'))
}
