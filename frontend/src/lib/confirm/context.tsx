'use client'

import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Textarea } from '@/components/ui/Textarea'
import styles from './confirm.module.css'

type ConfirmOptions = {
  title: string
  message?: string
  confirmLabel?: string
  cancelLabel?: string
  danger?: boolean
}
type PromptOptions = ConfirmOptions & { label: string; placeholder?: string; minLength?: number; maxLength?: number }
type ConfirmApi = {
  confirm: (options: ConfirmOptions) => Promise<boolean>
  prompt: (options: PromptOptions) => Promise<string | null>
}
type Request = (ConfirmOptions & Partial<PromptOptions>) & { withInput: boolean }

const ConfirmContext = createContext<ConfirmApi | null>(null)

export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const [request, setRequest] = useState<Request | null>(null)
  const [value, setValue] = useState('')
  const resolve = useRef<((result: string | null) => void) | null>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const previousFocus = useRef<HTMLElement | null>(null)
  const titleId = useId()
  const inputId = useId()

  const finish = useCallback((result: string | null) => {
    dialog.current?.close()
    resolve.current?.(result)
    resolve.current = null
    setRequest(null)
    previousFocus.current?.focus()
  }, [])

  const ask = useCallback((next: Request) => {
    // Một hộp thoại mới thay thế hộp thoại đang mở: coi như hộp cũ bị hủy.
    resolve.current?.(null)
    previousFocus.current = document.activeElement as HTMLElement
    setValue('')
    setRequest(next)
    return new Promise<string | null>((done) => {
      resolve.current = done
    })
  }, [])

  useEffect(() => {
    if (request && !dialog.current?.open) dialog.current?.showModal()
  }, [request])
  useEffect(() => () => resolve.current?.(null), [])

  const api = useMemo<ConfirmApi>(() => ({
    confirm: (options) => ask({ ...options, withInput: false }).then((result) => result !== null),
    prompt: (options) => ask({ ...options, withInput: true }),
  }), [ask])

  const minLength = request?.minLength ?? 1
  const trimmed = value.trim()
  const valid = !request?.withInput || (trimmed.length >= minLength && trimmed.length <= (request.maxLength ?? Infinity))

  return (
    <ConfirmContext.Provider value={api}>
      {children}
      <dialog
        ref={dialog}
        className={styles.dialog}
        aria-labelledby={titleId}
        onCancel={(event) => {
          event.preventDefault()
          finish(null)
        }}
      >
        <form
          onSubmit={(event) => {
            event.preventDefault()
            if (valid) finish(request?.withInput ? trimmed : '')
          }}
        >
          <h2 id={titleId}>{request?.title}</h2>
          {request?.message && <p className={styles.message}>{request.message}</p>}
          {request?.withInput && (
            <Textarea
              id={inputId}
              label={request.label}
              placeholder={request.placeholder}
              required
              maxLength={request.maxLength}
              rows={3}
              value={value}
              onChange={(event) => setValue(event.target.value)}
              hint={minLength > 1 ? `Tối thiểu ${minLength} ký tự (${trimmed.length}/${minLength}).` : undefined}
              autoFocus
            />
          )}
          <div className={styles.actions}>
            <Button type="button" variant="outline" onClick={() => finish(null)} autoFocus={!request?.withInput}>
              {request?.cancelLabel ?? 'Hủy'}
            </Button>
            <Button type="submit" variant={request?.danger ? 'destructive' : 'primary'} disabled={!valid}>
              {request?.confirmLabel ?? 'Xác nhận'}
            </Button>
          </div>
        </form>
      </dialog>
    </ConfirmContext.Provider>
  )
}

export function useConfirm() {
  const context = useContext(ConfirmContext)
  if (!context) throw new Error('useConfirm must be used inside ConfirmProvider')
  return context
}
