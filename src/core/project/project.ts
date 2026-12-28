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
