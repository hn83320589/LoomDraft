/** 把索引整理成人看的範圍，例如 [0,1,2,5] → 「1–3、6」。輸入須由小到大。 */
export function formatRanges(items: readonly number[]): string {
  const out: string[] = []
  for (let i = 0; i < items.length; ) {
    let j = i
    while (j + 1 < items.length && items[j + 1] === items[j] + 1) j++
    out.push(
      j - i >= 2
        ? `${items[i] + 1}–${items[j] + 1}`
        : j > i
          ? `${items[i] + 1}、${items[j] + 1}`
          : `${items[i] + 1}`,
    )
    i = j + 1
  }
  return out.join('、')
}

export const formatTime = (at: number): string =>
  new Date(at).toLocaleString('zh-TW', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
