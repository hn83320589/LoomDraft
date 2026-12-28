/** 專案尺寸上限。 */
export const MAX_WARPS = 2000
export const MAX_PICKS = 5000

export interface PaletteColor {
  readonly name: string
  /** 0xRRGGBB */
  readonly rgb: number
}

/** 穿綜、綁綜、踏序。索引一律從 0 開始。 */
export interface Structure {
  /** 每根經紗穿在哪一片綜。 */
  readonly threading: Uint16Array
  /** 每一緯踩哪個踏板。 */
  readonly treadling: Uint16Array
  /** 每個踏板一組綜框位元；1 代表該綜框的經紗浮在正面。 */
  readonly tieup: readonly Uint32Array[]
  readonly shaftCount: number
}

/** 完整設計。視為不可變：修改時建立新物件，未變動的陣列共用。 */
export interface Draft extends Structure {
  readonly warpColors: Uint16Array
  readonly weftColors: Uint16Array
  readonly palette: readonly PaletteColor[]
}

export interface Loom {
  readonly shafts: number
  readonly treadles: number
}

/** 工作室的織機：八片綜、十踏板，踩下時綜框下沉。 */
export const STUDIO_LOOM: Loom = { shafts: 8, treadles: 10 }
