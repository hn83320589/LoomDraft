export interface DecodedText {
  readonly text: string
  readonly warning?: string
}

/** 舊軟體的 WIF 常不是 UTF-8。結構只用英數字，所以換編碼只影響標題等文字。 */
export function decodeText(bytes: Uint8Array): DecodedText {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return { text: new TextDecoder('utf-16le').decode(bytes) }
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return { text: new TextDecoder('utf-16be').decode(bytes) }
  try {
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes) }
  } catch {
    try {
      return {
        text: new TextDecoder('big5', { fatal: true }).decode(bytes),
        warning: '檔案不是 UTF-8 編碼，已用 Big5 解讀；標題等文字請核對。',
      }
    } catch {
      return {
        text: new TextDecoder('windows-1252').decode(bytes),
        warning: '檔案不是 UTF-8 編碼，已用西歐編碼解讀；標題等文字可能有誤。',
      }
    }
  }
}
