import { useEffect, useRef, useState } from 'react'
import type { MiraImagePreview } from '../../../../src/config/miraImage'
import { validateMiraImagePreview } from '../lib/mira-image-preview'

export function useMiraImagePreview({ active, path, open, close, refresh = 0 }: {
  active: boolean
  path?: string
  open?: (path: string) => Promise<MiraImagePreview>
  close?: (id: string) => Promise<unknown>
  refresh?: number
}) {
  const [state, setState] = useState<{ key: string; preview?: MiraImagePreview; error?: string }>()
  const key = JSON.stringify([path ?? null, refresh])
  const openAvailable = Boolean(open)
  const openRef = useRef(open); openRef.current = open
  const closeRef = useRef(close); closeRef.current = close
  useEffect(() => {
    if (!active || !path) return
    if (!openRef.current) {
      setState({ key, error: '当前宿主不支持图片预览' })
      return
    }
    let disposed = false
    let opened: MiraImagePreview | undefined
    setState(undefined)
    let request: Promise<MiraImagePreview>
    try { request = Promise.resolve(openRef.current(path)) }
    catch (error) {
      setState({ key, error: error instanceof Error && error.message ? error.message : '图片读取失败，请重试。' })
      return
    }
    void request.then(value => {
      let preview: MiraImagePreview
      try { preview = validateMiraImagePreview(value, path) }
      catch (error) {
        if (!disposed) setState({ key, error: error instanceof Error ? error.message : '图片预览响应无效，请重试。' })
        return
      }
      opened = preview
      if (disposed) {
        void Promise.resolve(closeRef.current?.(preview.id)).catch(() => undefined)
        opened = undefined
        return
      }
      setState({ key, preview })
    }).catch(error => {
      if (!disposed) setState({ key, error: error instanceof Error && error.message ? error.message : '图片读取失败，请重试。' })
    })
    return () => {
      disposed = true
      if (opened) {
        void Promise.resolve(closeRef.current?.(opened.id)).catch(() => undefined)
        opened = undefined
      }
    }
  }, [active, path, key, openAvailable])
  const current = active && state?.key === key ? state : undefined
  return { key, preview: current?.preview, error: current?.error }
}
