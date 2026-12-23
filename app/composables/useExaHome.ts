import type {
  ExaHomeAcState,
  ExaHomeConfigStatus,
  ExaHomeConnectionTest,
  ExaHomeDashboardPayload,
  ExaHomeLayoutSection,
  ExaHomeLogsPayload,
  ExaHomeStateEvent,
} from '~/types/exahome'

export interface SaveExaHomeConfigPayload {
  base_url: string
  secret?: string
  label?: string
  timeout_ms?: number
}

export interface TestExaHomeConfigPayload {
  base_url?: string
  secret?: string
  timeout_ms?: number
}

export interface ExaHomeMideaAcPayload {
  remote_id: string
  power: boolean
  temp: number
  mode: 'cool' | 'auto' | 'dry' | 'fan' | 'heat'
  fan: 'auto' | 'low' | 'med' | 'high'
}

export interface ExaHomeSyncStatePayload {
  remote_id: string
  power?: '' | 'ON' | 'OFF'
  mode?: string
  button_id?: string
  values?: Record<string, string>
  ac?: ExaHomeAcState
  reset_defaults?: boolean
  clear?: boolean
}

export interface ExaHomeLayoutPayload {
  remote_id: string
  layout?: ExaHomeLayoutSection[]
  button_order?: string[]
}

export const useExaHome = () => {
  const { $axios } = useNuxtApp()

  const getConfig = async () => {
    const res = await $axios.get<BaseResponse<ExaHomeConfigStatus>>('/api/dashboard/exahome/config')
    return res.data.data
  }

  const saveConfig = async (payload: SaveExaHomeConfigPayload) => {
    const res = await $axios.put<BaseResponse<ExaHomeConfigStatus>>('/api/dashboard/exahome/config', payload)
    return res.data.data
  }

  const deleteConfig = async () => {
    const res = await $axios.delete<BaseResponse<{ deleted: boolean; config: ExaHomeConfigStatus }>>(
      '/api/dashboard/exahome/config'
    )
    return res.data.data
  }

  const testConnection = async (payload?: TestExaHomeConfigPayload) => {
    const res = await $axios.post<BaseResponse<ExaHomeConnectionTest>>(
      '/api/dashboard/exahome/test',
      payload ?? {}
    )
    return res.data.data
  }

  const getDashboardState = async () => {
    const res = await $axios.get<BaseResponse<ExaHomeDashboardPayload>>('/api/dashboard/exahome/state')
    return res.data.data
  }

  const pressButton = async (remote_id: string, button_id: string) => {
    const res = await $axios.post<BaseResponse<any>>('/api/dashboard/exahome/press', {
      remote_id,
      button_id,
    })
    return res.data.data
  }

  const controlMideaAc = async (payload: ExaHomeMideaAcPayload) => {
    const res = await $axios.post<BaseResponse<any>>('/api/dashboard/exahome/ac-midea', payload)
    return res.data.data
  }

  const syncRemoteState = async (payload: ExaHomeSyncStatePayload) => {
    const res = await $axios.put<BaseResponse<any>>('/api/dashboard/exahome/sync-state', payload)
    return res.data.data
  }

  const updateLayout = async (payload: ExaHomeLayoutPayload) => {
    const res = await $axios.put<BaseResponse<any>>('/api/dashboard/exahome/layout', payload)
    return res.data.data
  }

  const subscribeEvents = (handlers: {
    onEvent: (ev: ExaHomeStateEvent) => void
    onStatus?: (connected: boolean) => void
  }): (() => void) => {
    let closed = false
    let backoffMs = 1500
    let controller: AbortController | null = null
    let timer: ReturnType<typeof setTimeout> | null = null

    const scheduleReconnect = () => {
      if (closed) return
      handlers.onStatus?.(false)
      const wait = backoffMs
      backoffMs = Math.min(12000, backoffMs * 2)
      timer = setTimeout(() => {
        void connect()
      }, wait)
    }

    const connect = async () => {
      if (closed || !import.meta.client) return
      controller = new AbortController()
      try {
        const resp = await fetch('/api/dashboard/exahome/events', {
          method: 'GET',
          headers: { Accept: 'text/event-stream' },
          credentials: 'include',
          signal: controller.signal,
        })
        if (!resp.ok || !resp.body) {
          scheduleReconnect()
          return
        }
        backoffMs = 1500
        handlers.onStatus?.(true)

        const reader = resp.body.getReader()
        const decoder = new TextDecoder()
        let buffer = ''

        while (!closed) {
          const { done, value } = await reader.read()
          if (done) break
          buffer += decoder.decode(value, { stream: true })
          const blocks = buffer.split('\n\n')
          buffer = blocks.pop() ?? ''
          for (const block of blocks) {
            const dataLines = block
              .split('\n')
              .filter((line) => line.startsWith('data:'))
              .map((line) => line.slice(5).trimStart())
            if (!dataLines.length) continue
            try {
              const parsed = JSON.parse(dataLines.join('\n')) as ExaHomeStateEvent
              if (parsed?.state) handlers.onEvent(parsed)
            } catch {
              // ignore keep-alive or malformed event
            }
          }
        }
        if (!closed) scheduleReconnect()
      } catch {
        if (!closed) scheduleReconnect()
      }
    }

    void connect()

    return () => {
      closed = true
      if (timer) clearTimeout(timer)
      controller?.abort()
      handlers.onStatus?.(false)
    }
  }

  const testDevice = async (device_id: string) => {
    const res = await $axios.post<BaseResponse<any>>('/api/dashboard/exahome/device-test', {
      device_id,
    })
    return res.data.data
  }

  const getLogs = async (params?: { limit?: number; status?: string; search?: string }) => {
    const res = await $axios.get<BaseResponse<ExaHomeLogsPayload>>('/api/dashboard/exahome/logs', {
      params,
    })
    return res.data.data
  }

  return {
    getConfig,
    saveConfig,
    deleteConfig,
    testConnection,
    getDashboardState,
    pressButton,
    controlMideaAc,
    syncRemoteState,
    updateLayout,
    subscribeEvents,
    testDevice,
    getLogs,
  }
}
