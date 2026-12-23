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
export type ExaHomeSignalMode = '' | 'pure' | 'per_state' | 'protocol'
export type ExaHomeButtonColor = 'default' | 'red' | 'green' | 'blue' | 'amber' | 'purple'
export type ExaHomeButtonStateType = 'none' | 'toggle' | 'cycle' | 'value' | 'step'
export type ExaHomeLayoutSection = 'status' | 'ac' | 'buttons' | 'history'

export interface ExaHomeRemoteButton {
  id: string
  label: string
  icon: string
  color: ExaHomeButtonColor
  kind: ExaHomeButtonKind
  signal_mode?: ExaHomeSignalMode
  dp_id: string
  dp_value: string
  state_power: '' | 'ON' | 'OFF' | 'TOGGLE'
  state_mode: string
  state_type?: ExaHomeButtonStateType
  state_key?: string
  state_label?: string
  state_value?: string
  state_default?: string
  state_options?: string[]
  state_min?: number
  state_max?: number
  state_step?: number
  state_unit?: string
  span?: number
  require_state_key?: string
  require_state_value?: string
  require_state_always?: boolean
  reset_on_power_off?: boolean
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
  values?: Record<string, string>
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
  ac_protocol: string
  notes: string
  buttons: ExaHomeRemoteButton[]
  state_codes?: Record<string, Record<string, string>>
  layout?: ExaHomeLayoutSection[]
  state: ExaHomeRemoteState
  created_at: string
}

export interface ExaHomeStateEvent {
  event: 'snapshot' | 'remote_state' | 'remotes_changed' | 'devices_changed'
  remote_id?: string | null
  ts: string
  state: ExaHomeHomeState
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
