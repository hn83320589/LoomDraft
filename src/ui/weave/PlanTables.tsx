import type { WeavingPlan } from '../../core/loom/plan'
import { toHex } from '../../core/project/project'

/** 色塊加名稱：黑白列印或分辨不出顏色時，仍能從名稱辨認。 */
export function Yarn({ color }: { color: { name: string; rgb: number } }) {
  return (
    <span className="yarn-name">
      <i className="swatch" style={{ background: toHex(color.rgb) }} />
      {color.name}
    </span>
  )
}

function chunk<T>(items: readonly T[], size: number): T[][] {
  return Array.from({ length: Math.ceil(items.length / size) }, (_, i) =>
    items.slice(i * size, (i + 1) * size),
  )
}

/** 連續同色的經紗合併成一段。 */
function colorRuns(items: WeavingPlan['threading']) {
  const out: { color: { name: string; rgb: number }; count: number; from: number }[] = []
  for (const t of items) {
    const last = out.at(-1)
    if (last && last.color === t.color) last.count++
    else out.push({ color: t.color, count: 1, from: t.warp })
  }
  return out
}

export function TieupTable({ plan }: { plan: WeavingPlan }) {
  return (
    <section>
      <h2>綁綜</h2>
      <p>
        這台織機踩下踏板時，綁住的綜框會<strong>往下沉</strong>
        ，所以這裡列的是要沉下去的綜框，剛好是編輯器裡<strong>沒有打勾</strong>的那些。
      </p>
      <table className="tieup" data-testid="tieup">
        <thead>
          <tr>
            <th scope="col">踏板</th>
            <th scope="col">要綁的綜框</th>
          </tr>
        </thead>
        <tbody>
          {plan.treadles.map((t) => (
            <tr key={t.treadle}>
              <th scope="row">{t.treadle}</th>
              <td>{t.tie.length > 0 ? t.tie.join('、') : '不綁任何綜框'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {plan.unusedShafts.length > 0 && <p>第 {plan.unusedShafts.join('、')} 片綜沒有使用，不必綁。</p>}
    </section>
  )
}

export function ThreadingTable({ plan }: { plan: WeavingPlan }) {
  return (
    <section>
      <h2>穿綜</h2>
      <p>第 1 根經紗在最左邊，共 {plan.threading.length} 根。每列 10 根。</p>
      <table className="threading" data-testid="threading">
        <thead>
          <tr>
            <th scope="col">經紗</th>
            <th scope="col" colSpan={10}>
              綜框
            </th>
            <th scope="col">紗色</th>
          </tr>
        </thead>
        <tbody>
          {chunk(plan.threading, 10).map((row) => (
            <tr key={row[0].warp}>
              <th scope="row">
                {row[0].warp}–{row.at(-1)!.warp}
              </th>
              {Array.from({ length: 10 }, (_, i) => (
                <td key={i} className="shaft">
                  {row[i]?.shaft}
                </td>
              ))}
              <td className="runs">
                {colorRuns(row).map((r) => (
                  <span key={r.from}>
                    <Yarn color={r.color} /> {r.count}
                  </span>
                ))}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

export function PickTable({ plan }: { plan: WeavingPlan }) {
  return (
    <section>
      <h2>踏序</h2>
      <p>從第 1 緯開始，共 {plan.picks.length} 緯。由上往下、再由左往右讀。</p>
      <div className="pick-columns" data-testid="picks">
        {chunk(plan.picks, 10).map((group) => (
          <table key={group[0].pick}>
            <thead>
              <tr>
                <th scope="col">緯</th>
                <th scope="col">踏板</th>
                <th scope="col">緯紗</th>
              </tr>
            </thead>
            <tbody>
              {group.map((p) => (
                <tr key={p.pick}>
                  <th scope="row">{p.pick}</th>
                  <td className="treadle">{p.treadle}</td>
                  <td>
                    <Yarn color={p.color} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ))}
      </div>
    </section>
  )
}
