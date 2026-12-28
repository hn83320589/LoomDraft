import type { Structure } from '../core/draft/types'
import type { Analysis, AnalysisReply, AnalysisRequest } from './protocol'

interface Job {
  structure: Structure
  floatLimit: number
  done: (result: Analysis | Error) => void
}

/** 一次只執行一件；執行期間若有新要求，只保留最新的一件。 */
export class AnalysisClient {
  private readonly worker = new Worker(new URL('./analysis.worker.ts', import.meta.url), { type: 'module' })
  private running: { id: number; job: Job } | null = null
  private waiting: Job | null = null
  private nextId = 1

  constructor() {
    this.worker.onmessage = ({ data }: MessageEvent<AnalysisReply>) => {
      if (this.running?.id !== data.job) return
      this.finish(data.ok ? data.analysis : new Error(data.error))
    }
    this.worker.onerror = (e) => this.finish(new Error(e.message || '背景檢查無法啟動'))
  }

  request(structure: Structure, floatLimit: number, done: Job['done']): void {
    this.waiting = { structure, floatLimit, done }
    this.start()
  }

  dispose(): void {
    this.worker.terminate()
    this.running = null
    this.waiting = null
  }

  private start(): void {
    if (this.running || !this.waiting) return
    const job = this.waiting
    this.waiting = null
    this.running = { id: this.nextId++, job }
    const { threading, treadling, tieup, shaftCount } = job.structure
    const message: AnalysisRequest = {
      job: this.running.id,
      structure: { threading, treadling, tieup, shaftCount },
      floatLimit: job.floatLimit,
    }
    this.worker.postMessage(message)
  }

  private finish(result: Analysis | Error): void {
    const done = this.running?.job.done
    const superseded = this.waiting !== null
    this.running = null
    // 已經有更新的要求時，這份結果對應的是舊設計，直接丟棄。
    if (!superseded) done?.(result)
    this.start()
  }
}
