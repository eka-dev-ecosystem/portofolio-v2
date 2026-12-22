export type ExaHomeConfigSource = 'database' | 'env' | 'none'

export interface ExaHomeConfigStatus {
  configured: boolean
  source: ExaHomeConfigSource
  base_url: string
  has_secret: boolean
  secret_hint: string
  label: string
  timeout_ms: number
  env_fallback_available: boolean
  updated_at: string | null
}

export interface ExaHomeConnectionTest {
  reachable: boolean
  authenticated: boolean
  latency_ms: number
  base_url: string
  version: string
  port: number | null
  auth_status: string
  scope: string
  secret_name: string
  error?: string
}

export interface ExaHomeDevice {
  id: string
  name: string
  ip: string
  has_key: boolean
  version: string
  product_key: string
  control_type: number
  category: string
  last_seen: string
}

export type ExaHomeButtonKind = 'ir' | 'rf' | 'dp' | 'macro'
export type ExaHomeButtonColor = 'default' | 'red' | 'green' | 'blue' | 'amber' | 'purple'

export interface ExaHomeRemoteButton {
  id: string
  label: string
  icon: string
  color: ExaHomeButtonColor
  kind: ExaHomeButtonKind
  dp_id: string
  dp_value: string
  state_power: '' | 'ON' | 'OFF' | 'TOGGLE'
  state_mode: string
  notes: string
}

export interface ExaHomeAcState {
  temp: number
  mode: 'cool' | 'auto' | 'dry' | 'fan' | 'heat'
  fan: 'auto' | 'low' | 'med' | 'high'
}

export interface ExaHomeHistoryEntry {
  label: string
  icon: string
  power: string
  mode: string
  source: string
  at: string
}

export interface ExaHomeRemoteState {
  last_button_id: string
  last_label: string
  last_icon: string
  power: '' | 'ON' | 'OFF'
  mode: string
  ac?: ExaHomeAcState
  updated_at: string
  source: '' | 'press' | 'sync'
  history: ExaHomeHistoryEntry[]
}

export interface ExaHomeRemote {
  id: string
  name: string
  icon: string
  device_id: string
  columns: number
  ac_protocol: '' | 'midea'
  notes: string
  buttons: ExaHomeRemoteButton[]
  state: ExaHomeRemoteState
  created_at: string
}

export interface ExaHomeHomeState {
  devices: ExaHomeDevice[]
  remotes: ExaHomeRemote[]
  lan_ip: string
  lan_url: string
  port: number
  bind_host: string
}

export interface ExaHomeHealth {
  ok: boolean
  service?: string
  version?: string
  port?: number
}

export interface ExaHomeAuthStatus {
  authenticated: boolean
  auth_status: string
  secret_name: string
  scope: string
  require_secret: boolean
  needs_setup: boolean
  has_pin: boolean
  desktop_lock_enabled: boolean
}

export interface ExaHomeDashboardPayload {
  configured: boolean
  reachable: boolean
  config: ExaHomeConfigStatus
  health: ExaHomeHealth | null
  auth: ExaHomeAuthStatus | null
  state: ExaHomeHomeState | null
}

export interface ExaHomeAccessLog {
  id: number
  ts: string
  client_ip: string
  country: string
  method: string
  path: string
  action: string
  auth_status: string
  secret_name: string
  status_code: number
  latency_ms: number
  user_agent: string
}

export interface ExaHomeLogStats {
  total: number
  ok_count: number
  denied_count: number
  rate_limited_count: number
}

export interface ExaHomeLogsPayload {
  ok: boolean
  logs: ExaHomeAccessLog[]
  stats: ExaHomeLogStats
}
