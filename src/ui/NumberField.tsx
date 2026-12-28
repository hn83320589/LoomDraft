import { useEffect, useId, useState } from 'react'

/** 離開欄位或按 Enter 才生效；不合法時保留輸入並說明原因，不會套用。 */
export function NumberField({
  label,
  value,
  onCommit,
  min,
  max,
  integer = false,
  validate,
}: {
  label: string
  value: number
  onCommit: (v: number) => void
  min?: number
  max?: number
  integer?: boolean
  validate?: (v: number) => string | undefined
}) {
  const [text, setText] = useState(String(value))
  const [error, setError] = useState('')
  const id = useId()
  useEffect(() => {
    setText(String(value))
    setError('')
  }, [value])
  const commit = () => {
    const v = text.trim() === '' ? Number.NaN : Number(text)
    const problem = !Number.isFinite(v)
      ? '請輸入數字'
      : integer && !Number.isInteger(v)
        ? '請輸入整數'
        : (min !== undefined && v < min) || (max !== undefined && v > max)
          ? `請輸入 ${min} 到 ${max}`
          : (validate?.(v) ?? '')
    setError(problem)
    if (!problem && v !== value) onCommit(v)
  }
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        inputMode={integer ? 'numeric' : 'decimal'}
        value={text}
        aria-invalid={error !== ''}
        aria-describedby={`${id}-error`}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit()
        }}
      />
      <p id={`${id}-error`} className="bad" role="alert" hidden={!error}>
        {error}
      </p>
    </div>
  )
}
