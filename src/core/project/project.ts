import type { Draft } from '../draft/types'
import { DEFAULT_YARN, type YarnParams } from '../yarn/yarn'

/** 專案內容；不含識別碼與時間，匯入匯出都以此為準。 */
export interface ProjectContent {
  readonly name: string
  readonly draft: Draft
  readonly floatLimit: number
  readonly yarn: YarnParams
}

export interface Project extends ProjectContent {
  readonly id: string
  readonly createdAt: number
  readonly updatedAt: number
}

/** 織布進度，以及當時織布單的指紋；指紋為空字串代表沒有可比對的內容。 */
export interface ProgressMark {
  /** 目前要織的那一緯，從 0 開始，也就是已經織好的緯數。等於總緯數代表已織完；設計改短後可能更大。 */
  readonly pick: number
  /** 整份織布單的指紋。 */
  readonly planPrint: string
  /** 已經織好的部分（目前這一緯之前）的指紋。 */
  readonly wovenPrint: string
}

export const DEFAULT_FLOAT_LIMIT = 5
export const MAX_NAME = 80

export const cleanName = (name: string): string =>
  name.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME) || '未命名'

export const contentOf = (name: string, draft: Draft): ProjectContent => ({
  name,
  draft,
  floatLimit: DEFAULT_FLOAT_LIMIT,
  yarn: DEFAULT_YARN,
})

export const toHex = (rgb: number): string => `#${rgb.toString(16).padStart(6, '0')}`
