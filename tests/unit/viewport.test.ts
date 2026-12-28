import { expect, it } from 'vitest'
import { SAMPLES } from '../../src/core/project/samples'
import type { EditorSession } from '../../src/state/session'
import { Viewport } from '../../src/ui/editor/viewport'

const draft = SAMPLES.find((s) => s.id === 'twill')!.content.draft
const open = () =>
  new Viewport({
    state: { preview: null, history: { present: draft }, face: 'front' },
  } as unknown as EditorSession)
const bottom = (v: Viewport) => v.current.view.oy + v.current.height / v.current.view.scale

it('畫布高度改變時，視窗底部的緯紗不動，第 1 緯不會被推出畫面', () => {
  const v = open()
  v.resize(400, 200, 1)
  expect(bottom(v)).toBe(48)
  v.resize(400, 160, 1)
  expect(bottom(v)).toBe(48)
  v.pan(0, -60)
  const before = bottom(v)
  v.resize(400, 120, 1)
  expect(bottom(v)).toBeCloseTo(before)
})
