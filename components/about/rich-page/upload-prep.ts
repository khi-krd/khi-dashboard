/**
 * Getting a picture ready to travel.
 *
 * Phone photos are 4000–8000 px wide and 4–12 MB; the page never shows a picture wider than
 * ~1300 px and the website serves every picture through its resizing proxy, so most of those
 * bytes are thrown away on arrival. Shrinking the long edge to MAX_EDGE before the upload cuts
 * the transfer 5–10× and the picture is on the page seconds sooner. The size the page stores
 * (`width`/`height` on the <img>) is the uploaded file's, read here from the decoded bitmap, so
 * no second decode is needed.
 *
 * Only JPEG, PNG and WebP are re-encoded (JPEG stays JPEG; PNG/WebP become WebP, keeping their
 * transparency). GIFs, SVGs and anything the browser cannot decode travel untouched.
 */
export const MAX_EDGE = 2560

const SHRINKABLE = new Set(["image/jpeg", "image/png", "image/webp"])

export type PreparedImage = { file: File; width?: number; height?: number }

/** Pixel size of a picture the browser can show (object URL + <img>), or nothing. */
export function imageSize(file: File): Promise<{ width?: number; height?: number }> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      resolve({ width: img.naturalWidth, height: img.naturalHeight })
      URL.revokeObjectURL(url)
    }
    img.onerror = () => {
      resolve({})
      URL.revokeObjectURL(url)
    }
    img.src = url
  })
}

export async function prepareImage(file: File): Promise<PreparedImage> {
  if (!file.type.startsWith("image/")) return { file }
  let bitmap: ImageBitmap
  try {
    // "from-image": the camera's orientation tag is applied while decoding, so a re-encoded
    // photo (which loses that tag) is not left lying on its side.
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" })
  } catch {
    return { file, ...(await imageSize(file)) }
  }
  const { width, height } = bitmap
  const scale = Math.min(1, MAX_EDGE / Math.max(width, height, 1))
  if (scale === 1 || !SHRINKABLE.has(file.type)) {
    bitmap.close()
    return { file, width, height }
  }
  const w = Math.max(1, Math.round(width * scale))
  const h = Math.max(1, Math.round(height * scale))
  try {
    const canvas = document.createElement("canvas")
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext("2d")
    if (!ctx) throw new Error("no canvas")
    ctx.drawImage(bitmap, 0, 0, w, h)
    const jpeg = file.type === "image/jpeg"
    const type = jpeg ? "image/jpeg" : "image/webp"
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, type, jpeg ? 0.88 : 0.9))
    // A re-encode that did not get smaller (or a browser without WebP output) is not worth it.
    if (!blob || blob.size >= file.size || !blob.type.startsWith("image/")) return { file, width, height }
    const name = file.name.replace(/\.[^.]+$/, "") + (jpeg ? ".jpg" : ".webp")
    return { file: new File([blob], name, { type: blob.type, lastModified: file.lastModified }), width: w, height: h }
  } catch {
    return { file, width, height }
  } finally {
    bitmap.close()
  }
}
