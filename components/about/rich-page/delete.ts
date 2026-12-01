import { undo } from "@tiptap/pm/history"
import type { EditorView } from "@tiptap/pm/view"
import { toast } from "sonner"

import { NS } from "@/components/about/about-strings"

const S = NS.richPage

/**
 * Every block delete (toolbar buttons, section chrome, Backspace/Delete on a
 * selected block) goes through here: the admin confirms, `remove` runs as one
 * transaction, and the toast offers Undo (Ctrl/⌘+Z works too).
 */
export function confirmDelete(view: EditorView, message: string, remove: () => void): boolean {
  if (!window.confirm(message)) return false
  remove()
  toastUndo(view, S.deletes.done)
  return true
}

/** A toast whose action undoes the last step. */
export function toastUndo(view: EditorView, message: string) {
  toast(message, {
    action: {
      label: S.deletes.undo,
      onClick: () => {
        undo(view.state, view.dispatch)
        view.focus()
      },
    },
  })
}
