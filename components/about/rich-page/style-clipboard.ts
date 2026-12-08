/**
 * The copied look of a block (the context menu's "copy style" / "paste style"): one per browser
 * tab, outliving every menu. Kept behind functions so no component mutates module state itself.
 */
export type CopiedStyle = { type: string; attrs: Record<string, unknown> }

let copied: CopiedStyle | null = null

export function copyStyle(next: CopiedStyle) {
  copied = next
}

export function copiedStyle(): CopiedStyle | null {
  return copied
}
