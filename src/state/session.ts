import type { FloatRecord } from '../core/analyze/floats'
import { type Clip, clipFits, makeSelection, paste, type Region, type Selection } from '../core/draft/select'
import type { Draft } from '../core/draft/types'
import type { Project } from '../core/project/project'
import type { ClothMode } from '../core/raster/raster'
import type { Face } from '../core/raster/view'
import type { YarnParams } from '../core/yarn/yarn'
import { putProject, storageMessage } from '../storage/db'
import { AnalysisClient } from '../worker/client'
import type { Analysis } from '../worker/protocol'
import { type History, record, redo, startHistory, undo } from './history'
import { Store } from './store'

export type Tool = 'draw' | 'select' | 'pan'

export interface Cell {
  readonly region: Region
  readonly x: number
  readonly y: number
}

export interface EditorState {
  readonly id: string
  readonly createdAt: number
  readonly name: string
  readonly floatLimit: number
  readonly yarn: YarnParams
  readonly history: History<Draft>
  /** 拖曳途中的暫時結果；放開後才成為一個復原步驟。 */
  readonly preview: Draft | null
  readonly tool: Tool
  readonly color: number
  readonly selection: Selection | null
  readonly cursor: Cell | null
  readonly clip: Clip | null
  readonly mode: ClothMode
  readonly face: Face
  readonly showFloats: boolean
  readonly showLayers: boolean
  readonly focus: FloatRecord | null
  readonly analysis: Analysis | null
  /** 檢查結果對應的設計；與目前設計不同時代表還在檢查。 */
  readonly analysedDraft: Draft | null
  readonly analysisError: string | null
  readonly saving: number
  readonly saveError: string | null
  readonly notice: string | null
  readonly readOnly: boolean
}

export const draftOf = (s: EditorState): Draft => s.preview ?? s.history.present
export const isFresh = (s: EditorState): boolean => s.analysis !== null && s.analysedDraft === draftOf(s)

/** 一個開啟中的專案：編輯狀態、復原、自動儲存與背景檢查。 */
export class EditorSession {
  readonly store: Store<EditorState>
  private readonly analysis = new AnalysisClient()

  constructor(project: Project) {
    this.store = new Store<EditorState>({
      id: project.id,
      createdAt: project.createdAt,
      name: project.name,
      floatLimit: project.floatLimit,
      yarn: project.yarn,
      history: startHistory(project.draft),
      preview: null,
      tool: 'draw',
      color: 0,
      selection: null,
      cursor: null,
      clip: null,
      mode: 'structure',
      face: 'front',
      showFloats: true,
      showLayers: true,
      focus: null,
      analysis: null,
      analysedDraft: null,
      analysisError: null,
      saving: 0,
      saveError: null,
      notice: null,
      readOnly: false,
    })
    this.analyse()
  }

  get state(): EditorState {
    return this.store.get()
  }

  dispose(): void {
    this.analysis.dispose()
  }

  project(): Project {
    const s = this.state
    return {
      id: s.id,
      createdAt: s.createdAt,
      updatedAt: Date.now(),
      name: s.name,
      floatLimit: s.floatLimit,
      yarn: s.yarn,
      draft: s.history.present,
    }
  }

  commit(draft: Draft, notice: string | null = null): void {
    if (this.state.readOnly) return
    this.applyHistory(record(this.state.history, draft), notice)
  }

  setPreview(preview: Draft | null): void {
    if (this.state.readOnly) return
    this.store.set({ preview })
    this.analyse()
  }

  undo(): void {
    if (!this.state.readOnly) this.applyHistory(undo(this.state.history))
  }

  redo(): void {
    if (!this.state.readOnly) this.applyHistory(redo(this.state.history))
  }

  setMeta(patch: Partial<Pick<EditorState, 'name' | 'floatLimit' | 'yarn'>>): void {
    if (this.state.readOnly) return
    this.store.set(patch)
    if (patch.floatLimit !== undefined) {
      this.store.set({ focus: null, analysedDraft: null })
      this.analyse()
    }
    this.save()
  }

  /** 貼上並選取貼上的範圍。 */
  pasteAt(cell: Cell): void {
    const { clip } = this.state
    if (!clip) return
    if (!clipFits(clip, cell.region)) {
      this.store.set({ notice: '複製的內容不能貼在這一區。' })
      return
    }
    const colors = this.state.history.present.palette.length
    // 複製之後復原「新增顏色」，色號就不存在了。
    if (clip.kind === 'colors' && clip.values.some((c) => c >= colors)) {
      this.store.set({ notice: '複製的顏色已經不在色盤裡，不能貼上。' })
      return
    }
    const { draft, clipped } = paste(this.state.history.present, cell.region, cell, clip)
    this.commit(draft, clipped > 0 ? `超出邊界，有 ${clipped} 格沒有貼上。` : null)
    const width = clip.kind === 'cells' ? clip.width : clip.values.length
    const height = clip.kind === 'cells' ? clip.height : clip.values.length
    this.store.set({
      selection: makeSelection(draft, cell.region, cell, { x: cell.x + width - 1, y: cell.y + height - 1 }),
    })
  }

  save(): void {
    this.store.set({ saving: this.state.saving + 1 })
    putProject(this.project()).then(
      () => this.store.set({ saving: this.state.saving - 1, saveError: null }),
      (e) => this.store.set({ saving: this.state.saving - 1, saveError: storageMessage(e) }),
    )
  }

  private applyHistory(history: History<Draft>, notice: string | null = null): void {
    const changed = history !== this.state.history
    const { selection, color } = this.state
    this.store.set({
      history,
      preview: null,
      notice,
      focus: changed ? null : this.state.focus,
      color: Math.min(color, history.present.palette.length - 1),
      // 尺寸改變後，舊的選取可能超出邊界。
      selection:
        selection &&
        makeSelection(
          history.present,
          selection.region,
          { x: selection.x0, y: selection.y0 },
          { x: selection.x1, y: selection.y1 },
        ),
    })
    this.analyse()
    if (changed) this.save()
  }

  private analyse(): void {
    const draft = draftOf(this.state)
    if (this.state.analysedDraft === draft) return
    this.analysis.request(draft, this.state.floatLimit, (result) => {
      if (result instanceof Error) this.store.set({ analysisError: result.message })
      else {
        this.store.set({ analysis: result, analysedDraft: draft, analysisError: null })
        // 等待期間設計可能又改回別的版本，補檢查目前的內容。
        this.analyse()
      }
    })
  }
}
