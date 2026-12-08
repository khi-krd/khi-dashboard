import { applyUiLanguage } from "@/components/about/rich-page/apply-ui-lang"

// A side-effect module: imported FIRST by designer.tsx so the English strings are in place before any
// other designer module reads its (module-level) labels.
applyUiLanguage()
