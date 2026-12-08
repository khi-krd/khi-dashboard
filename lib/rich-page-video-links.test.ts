import { describe, expect, it } from "vitest"

import { fileTitle, htmlIsJustTheUrl, isBareUrl, videoAttrsFor } from "@/lib/rich-page-video-links"
import { videoPageUrl } from "@/lib/rich-page/schema"

describe("video links in text", () => {
  it("recognises YouTube, Vimeo and direct video files, nothing else", () => {
    expect(videoAttrsFor("https://youtu.be/LFo3Zt6RAzU")).toMatchObject({ provider: "youtube", id: "LFo3Zt6RAzU", file: null })
    expect(videoAttrsFor("https://vimeo.com/123456789")).toMatchObject({ provider: "vimeo", id: "123456789" })
    expect(videoAttrsFor("https://cdn.test/media/team-visit_2024.mp4?x=1")).toMatchObject({
      file: "https://cdn.test/media/team-visit_2024.mp4?x=1",
      title: "team visit 2024",
      width: 100,
      align: "center",
    })
    expect(videoAttrsFor("https://example.org/page")).toBeNull()
    expect(videoAttrsFor("https://cdn.test/file.pdf")).toBeNull()
    expect(videoAttrsFor("javascript:alert(1)")).toBeNull()
    expect(videoAttrsFor(12)).toBeNull()
  })

  it("writes the page address back for 'show as link'", () => {
    expect(videoPageUrl(videoAttrsFor("https://www.youtube.com/watch?v=LFo3Zt6RAzU&t=10")!)).toBe("https://www.youtube.com/watch?v=LFo3Zt6RAzU")
    expect(videoPageUrl(videoAttrsFor("https://player.vimeo.com/video/123456789")!)).toBe("https://vimeo.com/123456789")
    expect(videoPageUrl(videoAttrsFor("https://cdn.test/v.webm")!)).toBe("https://cdn.test/v.webm")
  })

  it("only a bare address pasted on its own counts as a video-link paste", () => {
    expect(isBareUrl(" https://youtu.be/LFo3Zt6RAzU ")).toBe(true)
    expect(isBareUrl("watch this https://youtu.be/LFo3Zt6RAzU")).toBe(false)
    expect(isBareUrl("youtu.be/LFo3Zt6RAzU")).toBe(false)
    const url = "https://youtu.be/LFo3Zt6RAzU"
    expect(htmlIsJustTheUrl("", url)).toBe(true)
    expect(htmlIsJustTheUrl(`<meta charset="utf-8"><a href="${url}">${url}</a>`, url)).toBe(true)
    expect(htmlIsJustTheUrl(`<p>${url}</p>`, url)).toBe(true)
    expect(htmlIsJustTheUrl(`<p>Watch: <a href="${url}">${url}</a></p>`, url)).toBe(false)
  })

  it("makes a title from a file name", () => {
    expect(fileTitle("https://cdn.test/a/b/Kurdish%20songs-2.MP4")).toBe("Kurdish songs 2")
    expect(fileTitle("not a url")).toBe("not a url")
  })
})
