import type { FloatReport } from '../core/analyze/floats'
import type { LiftableSet } from '../core/analyze/layers'
import type { Cloth } from '../core/draft/cloth'
import type { Structure } from '../core/draft/types'

export interface AnalysisRequest {
  readonly job: number
  readonly structure: Structure
  readonly floatLimit: number
}

export interface Analysis {
  readonly floats: FloatReport
  readonly liftable: LiftableSet | null
  readonly liftMask: Cloth | null
  /** 這塊布最少需要的片數與踏板數。 */
  readonly minimum: { readonly shafts: number; readonly treadles: number }
}

export type AnalysisReply =
  { job: number; ok: true; analysis: Analysis } | { job: number; ok: false; error: string }
