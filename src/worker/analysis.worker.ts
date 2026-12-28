import { findFloats } from '../core/analyze/floats'
import { findLiftable, liftableMask } from '../core/analyze/layers'
import { minimumFor } from '../core/derive/derive'
import { computeCloth } from '../core/draft/cloth'
import type { AnalysisReply, AnalysisRequest } from './protocol'

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<AnalysisRequest>) => void) | null
  postMessage(reply: AnalysisReply, transfer?: Transferable[]): void
}

scope.onmessage = ({ data: { job, structure, floatLimit } }) => {
  try {
    const cloth = computeCloth(structure)
    const floats = findFloats(cloth, floatLimit)
    const liftable = findLiftable(cloth)
    const liftMask = liftable && liftableMask(cloth, liftable)
    const transfer: Transferable[] = [
      floats.records.buffer,
      floats.frontMask.bits.buffer,
      floats.backMask.bits.buffer,
      ...(liftMask ? [liftMask.bits.buffer] : []),
    ]
    scope.postMessage(
      { job, ok: true, analysis: { floats, liftable, liftMask, minimum: minimumFor(cloth) } },
      transfer,
    )
  } catch (e) {
    scope.postMessage({ job, ok: false, error: e instanceof Error ? e.message : String(e) })
  }
}
