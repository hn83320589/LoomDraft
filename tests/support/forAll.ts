import { Rng } from './random'

export const DEFAULT_SEED = 20261228

/**
 * 性質測試。失敗時印出可重現的種子與案例，例如：
 *   LOOM_SEED=20261228 LOOM_CASE=417 npm test
 */
export function forAll<T>(
  runs: number,
  generate: (rng: Rng) => T,
  check: (value: T) => void,
  env = process.env,
): void {
  const seed = env.LOOM_SEED ? Number(env.LOOM_SEED) : DEFAULT_SEED
  const only = env.LOOM_CASE ? Number(env.LOOM_CASE) : undefined
  for (let i = only ?? 0; i < (only === undefined ? runs : only + 1); i++) {
    // 每個案例用獨立種子，單獨重跑時不必先跑前面的案例。
    const value = generate(new Rng((Math.imul(seed, 31) + Math.imul(i, 0x9e3779b1)) >>> 0))
    try {
      check(value)
    } catch (cause) {
      const reason = cause instanceof Error ? cause.message : String(cause)
      throw new Error(`性質測試失敗，重現方式：LOOM_SEED=${seed} LOOM_CASE=${i}\n${reason}`, { cause })
    }
  }
}
