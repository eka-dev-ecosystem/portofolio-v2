import type {
  ExaHomeConfigStatus,
  ExaHomeConnectionTest,
  ExaHomeDashboardPayload,
  ExaHomeLogsPayload,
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
  clear?: boolean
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
    testDevice,
    getLogs,
  }
}
