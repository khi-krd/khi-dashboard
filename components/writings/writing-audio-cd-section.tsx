"use client"

import {
  CloudArrowUpIcon,
  MusicalNoteIcon,
  PhotoIcon,
} from "@heroicons/react/24/outline"
import Image from "next/image"

import { TIPTAP_NS } from "@/components/shared/tiptap-strings"
import { NS } from "@/components/writings/writings-strings"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { MAX_UPLOAD_BYTES, useFileUpload } from "@/hooks/use-file-upload"
import { useObjectUrl } from "@/hooks/use-object-url"
import { isOptimizableImageSrc } from "@/lib/image-src"
import { humanReadableSize, urlBasename } from "@/lib/writing-format"
import { cn } from "@/lib/utils"

const AUDIO_ACCEPT = ".mp3,.wav,.m4a,.aac,.ogg,audio/*"
const IMAGE_ACCEPT = ".png,.jpg,.jpeg,.webp,image/*"

/**
 * دەنگی کتێب + وێنەی سی دی — rendered in the sound form's own style: the
 * audio slot mirrors SoundSourcePanel (player inside the drop area, file
 * name + change/remove under it, always-visible URL field) and the cover
 * mirrors SoundCoverSlot (square preview with a hover action overlay,
 * collapsible URL). Each field is fully independent — clearing one never
 * touches the other.
 */
export function WritingAudioCdSection({
  audioFile,
  audioUrl,
  cdCoverFile,
  cdCoverUrl,
  onAudioFileChange,
  onAudioUrlChange,
  onCdCoverFileChange,
  onCdCoverUrlChange,
}: {
  audioFile: File | null
  audioUrl: string
  cdCoverFile: File | null
  cdCoverUrl: string
  onAudioFileChange: (f: File | null) => void
  onAudioUrlChange: (s: string) => void
  onCdCoverFileChange: (f: File | null) => void
  onCdCoverUrlChange: (s: string) => void
}) {
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      <AudioSlot
        stagedFile={audioFile}
        url={audioUrl}
        onFileChange={onAudioFileChange}
        onUrlChange={onAudioUrlChange}
      />
      <CoverSlot
        stagedFile={cdCoverFile}
        url={cdCoverUrl}
        onFileChange={onCdCoverFileChange}
        onUrlChange={onCdCoverUrlChange}
      />
    </div>
  )
}

/** The SoundSourcePanel look: player in the drop area, name/links, URL field. */
function AudioSlot({
  stagedFile,
  url,
  onFileChange,
  onUrlChange,
}: {
  stagedFile: File | null
  url: string
  onFileChange: (f: File | null) => void
  onUrlChange: (s: string) => void
}) {
  const localPreview = useObjectUrl(stagedFile)
  const effectiveUrl = url.trim()
  const playbackSrc = localPreview || effectiveUrl || ""
  const displayName = stagedFile?.name ?? (effectiveUrl ? urlBasename(effectiveUrl) : null)

  const [
    { isDragging, errors: uploadErrors },
    {
      handleDragEnter,
      handleDragLeave,
      handleDragOver,
      handleDrop,
      openFileDialog,
      getInputProps,
      removeFile,
    },
  ] = useFileUpload({
    maxFiles: 1,
    maxSize: MAX_UPLOAD_BYTES,
    accept: AUDIO_ACCEPT,
    multiple: false,
    onFilesAdded: (added) => {
      const entry = added[0]
      if (!entry?.file || !(entry.file instanceof File)) return
      onFileChange(entry.file)
      queueMicrotask(() => removeFile(entry.id))
    },
  })

  return (
    <div className="border-border space-y-3 rounded-lg border p-4">
      <Label className="text-sm font-medium">{NS.field.audio_label}</Label>

      <div
        className={cn(
          "relative flex flex-col items-center justify-center rounded-xl border border-dashed p-4 transition-colors",
          isDragging && "border-primary bg-primary/5",
        )}
        onDragEnter={handleDragEnter}
        onDragLeave={handleDragLeave}
        onDragOver={handleDragOver}
        onDrop={handleDrop}
      >
        <input {...getInputProps()} className="sr-only" />
        {playbackSrc ? (
          <audio
            key={playbackSrc}
            src={playbackSrc}
            controls
            preload="metadata"
            className="w-full"
          />
        ) : (
          <button
            type="button"
            onClick={openFileDialog}
            className="text-muted-foreground flex flex-col items-center gap-2 py-6 text-sm"
          >
            <CloudArrowUpIcon className="size-10 opacity-50" />
            {NS.field.audio_drop}
          </button>
        )}
      </div>

      {playbackSrc ? (
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <MusicalNoteIcon className="text-muted-foreground size-4 shrink-0" aria-hidden />
          <span className="min-w-0 flex-1 truncate font-medium">{displayName}</span>
          {stagedFile ? (
            <span className="text-muted-foreground">{humanReadableSize(stagedFile.size)}</span>
          ) : null}
          <button
            type="button"
            className="text-primary underline"
            onClick={openFileDialog}
          >
            {NS.field.audio_replace}
          </button>
          <button
            type="button"
            className="text-destructive underline"
            onClick={() => {
              onFileChange(null)
              onUrlChange("")
            }}
          >
            {NS.field.audio_remove}
          </button>
        </div>
      ) : null}

      <div className="space-y-1">
        <Label className="text-muted-foreground text-xs">
          {TIPTAP_NS.audio.urlLabel}
        </Label>
        <Input
          dir="ltr"
          value={url}
          onChange={(e) => onUrlChange(e.target.value)}
          placeholder="https://…"
          className="h-8 font-mono text-xs"
        />
      </div>

      <p className="text-muted-foreground text-xs">{NS.field.audio_helper}</p>
      {uploadErrors[0] ? (
        <p className="text-destructive text-xs">{uploadErrors[0]}</p>
      ) : null}
    </div>
  )
}

/** The SoundCoverSlot look: square preview, hover actions, collapsible URL. */
function CoverSlot({
  stagedFile,
  url,
  onFileChange,
  onUrlChange,
}: {
  stagedFile: File | null
  url: string
  onFileChange: (f: File | null) => void
  onUrlChange: (s: string) => void
}) {
  const localPreview = useObjectUrl(stagedFile)
  const preview = localPreview || url.trim() || null

  const [
    { isDragging, errors: uploadErrors },
    {
      handleDragEnter,
      handleDragLeave,
      handleDragOver,
      handleDrop,
      openFileDialog,
      getInputProps,
      clearFiles,
      removeFile,
    },
  ] = useFileUpload({
    maxFiles: 1,
    maxSize: MAX_UPLOAD_BYTES,
    accept: IMAGE_ACCEPT,
    multiple: false,
    onFilesAdded: (added) => {
      const entry = added[0]
      if (!entry?.file || !(entry.file instanceof File)) return
      onFileChange(entry.file)
      queueMicrotask(() => removeFile(entry.id))
    },
  })

  return (
    <div className="space-y-2">
      <Label className="text-muted-foreground flex items-center gap-1 text-xs font-medium">
        <PhotoIcon className="size-3.5" aria-hidden />
        {NS.field.cd_cover_label}
      </Label>
      <div
        className={cn(
          "border-border relative aspect-square overflow-hidden rounded-lg border border-dashed transition-colors",
          isDragging && "border-primary bg-primary/5",
        )}
        onDragEnter={handleDragEnter}
        onDragLeave={handleDragLeave}
        onDragOver={handleDragOver}
        onDrop={handleDrop}
      >
        <input {...getInputProps()} className="sr-only" />
        {preview ? (
          <>
            <Image
              src={preview}
              alt={NS.field.cd_cover_label}
              fill
              className="object-cover"
              unoptimized={!isOptimizableImageSrc(preview)}
            />
            <div className="absolute inset-x-0 top-0 flex justify-between gap-2 bg-gradient-to-b from-black/60 to-transparent p-2 opacity-0 transition-opacity hover:opacity-100">
              <button
                type="button"
                className="text-xs text-white underline-offset-2 hover:underline"
                onClick={openFileDialog}
              >
                {NS.action.change}
              </button>
              <button
                type="button"
                className="text-destructive text-xs underline-offset-2 hover:underline"
                onClick={() => {
                  clearFiles()
                  onFileChange(null)
                  onUrlChange("")
                }}
              >
                {NS.action.delete}
              </button>
            </div>
          </>
        ) : (
          <button
            type="button"
            className="text-muted-foreground flex size-full flex-col items-center justify-center gap-2 p-4 text-center text-xs"
            onClick={openFileDialog}
          >
            <PhotoIcon className="size-8 opacity-40" aria-hidden />
            <span>{NS.field.cd_cover_drop}</span>
          </button>
        )}
      </div>
      <p className="text-muted-foreground text-xs">{NS.field.cd_cover_helper}</p>
      <Collapsible>
        <CollapsibleTrigger className="text-muted-foreground hover:text-foreground text-xs underline">
          {NS.action.use_url_instead}
        </CollapsibleTrigger>
        <CollapsibleContent className="pt-2">
          <Input
            dir="ltr"
            value={url}
            onChange={(e) => onUrlChange(e.target.value)}
            placeholder="https://…"
            className="font-mono text-xs"
          />
        </CollapsibleContent>
      </Collapsible>
      {uploadErrors[0] ? (
        <p className="text-destructive text-xs">{uploadErrors[0]}</p>
      ) : null}
    </div>
  )
}
