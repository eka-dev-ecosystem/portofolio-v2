<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useExaHome } from '~/composables/useExaHome'
import { useToastCustom } from '~/composables/useToastCustom'
import type {
  ExaHomeAccessLog,
  ExaHomeAcState,
  ExaHomeAuthStatus,
  ExaHomeButtonColor,
  ExaHomeButtonStateType,
  ExaHomeConfigStatus,
  ExaHomeConnectionTest,
  ExaHomeDevice,
  ExaHomeHealth,
  ExaHomeHomeState,
  ExaHomeLayoutSection,
  ExaHomeLogStats,
  ExaHomeRemote,
  ExaHomeRemoteButton,
} from '~/types/exahome'

definePageMeta({
  layout: 'dashboard',
  breadCrumb: [
    { title: 'Dashboard', link: '/dashboard' },
    { title: 'ExaHome' },
  ],
})

const exahome = useExaHome()
const toast = useToastCustom()

type TabKey = 'remotes' | 'devices' | 'logs'

const activeTab = ref<TabKey>('remotes')
const isLoading = ref(true)
const isRefreshing = ref(false)
const showConfigPanel = ref(false)
const showSecret = ref(false)

const config = ref<ExaHomeConfigStatus | null>(null)
const health = ref<ExaHomeHealth | null>(null)
const auth = ref<ExaHomeAuthStatus | null>(null)
const state = ref<ExaHomeHomeState | null>(null)
const isReachable = ref(false)
const liveConnected = ref(false)
const connectionError = ref('')
let unsubscribeSse: (() => void) | null = null

const editLayoutMode = ref(false)
const dragSection = ref<ExaHomeLayoutSection | null>(null)
const dragBtnId = ref<string | null>(null)

const showSyncPanel = ref(false)
const syncPower = ref<'' | 'ON' | 'OFF'>('')
const syncValues = ref<Record<string, string>>({})
const syncAc = reactive<ExaHomeAcState>({ temp: 25, mode: 'cool', fan: 'auto' })

const DEFAULT_LAYOUT: ExaHomeLayoutSection[] = ['status', 'ac', 'buttons', 'history']
const SECTION_LABELS: Record<ExaHomeLayoutSection, string> = {
  status: 'Status Real & Indikator',
  ac: 'Smart AC Thermostat',
  buttons: 'Grid Tombol Remote',
  history: 'Riwayat Terakhir',
}

const configForm = reactive({
  base_url: '',
  secret: '',
  label: 'Home Server',
  timeout_ms: 10000,
})

const isSavingConfig = ref(false)
const isDeletingConfig = ref(false)
const isTestingConfig = ref(false)
const testResult = ref<ExaHomeConnectionTest | null>(null)

const selectedRemoteId = ref<string>('')
const pressingButtonId = ref<string>('')
const acBusy = ref(false)
const syncBusy = ref(false)

const deviceTestResults = ref<Record<string, { ok: boolean; message: string; at: string }>>({})
const testingDeviceId = ref<string>('')

const logs = ref<ExaHomeAccessLog[]>([])
const logStats = ref<ExaHomeLogStats>({
  total: 0,
  ok_count: 0,
  denied_count: 0,
  rate_limited_count: 0,
})
const logsLoading = ref(false)
const logsError = ref('')
const logStatusFilter = ref('ALL')
const logSearch = ref('')

const acModes = [
  { key: 'cool', label: 'Cool', icon: 'carbon:snowflake' },
  { key: 'auto', label: 'Auto', icon: 'carbon:automatic' },
  { key: 'dry', label: 'Dry', icon: 'carbon:humidity' },
  { key: 'fan', label: 'Fan', icon: 'carbon:windy' },
] as const

const acFans = [
  { key: 'auto', label: 'Auto' },
  { key: 'low', label: 'Low' },
  { key: 'med', label: 'Med' },
  { key: 'high', label: 'High' },
] as const

const remotes = computed<ExaHomeRemote[]>(() => state.value?.remotes ?? [])
const devices = computed<ExaHomeDevice[]>(() => state.value?.devices ?? [])

const selectedRemote = computed<ExaHomeRemote | null>(() => {
  if (remotes.value.length === 0) return null
  return remotes.value.find((r) => r.id === selectedRemoteId.value) ?? remotes.value[0] ?? null
})

const currentAcTemp = computed(() => selectedRemote.value?.state?.ac?.temp ?? 24)
const currentAcMode = computed(() => selectedRemote.value?.state?.ac?.mode ?? 'cool')
const currentAcFan = computed(() => selectedRemote.value?.state?.ac?.fan ?? 'auto')
const isAcOn = computed(() => selectedRemote.value?.state?.power === 'ON')

const isConfigured = computed(() => Boolean(config.value?.configured))

const getErrorMessage = (err: any, fallback: string) => {
  return (
    err?.response?.data?.message ||
    err?.data?.message ||
    err?.message ||
    fallback
  )
}

const formatTime = (iso?: string) => {
  if (!iso) return '-'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
}

const buttonColorClasses = (color: ExaHomeButtonColor) => {
  switch (color) {
    case 'red':
      return 'bg-rose-500/10 border-rose-500/25 hover:border-rose-400/60 hover:bg-rose-500/20 text-rose-200'
    case 'green':
      return 'bg-emerald-500/10 border-emerald-500/25 hover:border-emerald-400/60 hover:bg-emerald-500/20 text-emerald-200'
    case 'blue':
      return 'bg-cyan-500/10 border-cyan-500/25 hover:border-cyan-400/60 hover:bg-cyan-500/20 text-cyan-200'
    case 'amber':
      return 'bg-amber-500/10 border-amber-500/25 hover:border-amber-400/60 hover:bg-amber-500/20 text-amber-200'
    case 'purple':
      return 'bg-violet-500/10 border-violet-500/25 hover:border-violet-400/60 hover:bg-violet-500/20 text-violet-200'
    default:
      return 'bg-white/[0.04] border-white/10 hover:border-cyan-400/40 hover:bg-white/[0.08] text-white'
  }
}

const kindBadgeClass = (kind: string) => {
  switch (kind) {
    case 'ir':
      return 'bg-cyan-500/15 text-cyan-300 border-cyan-500/25'
    case 'rf':
      return 'bg-amber-500/15 text-amber-300 border-amber-500/25'
    case 'dp':
      return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/25'
    case 'macro':
      return 'bg-violet-500/15 text-violet-300 border-violet-500/25'
    default:
      return 'bg-white/10 text-zinc-300 border-white/15'
  }
}

const logStatusClass = (status: string) => {
  switch (status) {
    case 'OK':
      return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/25'
    case 'RATE_LIMITED':
      return 'bg-amber-500/15 text-amber-300 border-amber-500/25'
    default:
      return 'bg-rose-500/15 text-rose-300 border-rose-500/25'
  }
}

const applyConfigToForm = (cfg: ExaHomeConfigStatus) => {
  config.value = cfg
  configForm.base_url = cfg.base_url || ''
  configForm.label = cfg.label || 'Home Server'
  configForm.timeout_ms = cfg.timeout_ms || 10000
}

const loadState = async (silent = false) => {
  if (silent) isRefreshing.value = true
  else isLoading.value = true
  connectionError.value = ''

  try {
    const data = await exahome.getDashboardState()
    applyConfigToForm(data.config)
    health.value = data.health
    auth.value = data.auth
    state.value = data.state
    isReachable.value = data.reachable

    if (!data.configured) {
      showConfigPanel.value = true
    } else if (data.state?.remotes?.length && !selectedRemoteId.value) {
      selectedRemoteId.value = data.state.remotes[0]!.id
    }
  } catch (err: any) {
    isReachable.value = false
    connectionError.value = getErrorMessage(err, 'Gagal menghubungi server ExaHome.')
    try {
      const cfg = await exahome.getConfig()
      applyConfigToForm(cfg)
      if (!cfg.configured) showConfigPanel.value = true
    } catch {
      showConfigPanel.value = true
    }
  } finally {
    isLoading.value = false
    isRefreshing.value = false
  }
}

const loadLogs = async () => {
  if (!isConfigured.value) return
  logsLoading.value = true
  logsError.value = ''
  try {
    const data = await exahome.getLogs({
      limit: 50,
      status: logStatusFilter.value !== 'ALL' ? logStatusFilter.value : undefined,
      search: logSearch.value.trim() || undefined,
    })
    logs.value = data.logs ?? []
    logStats.value = data.stats ?? logStats.value
  } catch (err: any) {
    const statusCode = err?.response?.status
    if (statusCode === 403) {
      logsError.value = 'Secret yang dipakai berscope control/readonly. Gunakan secret berscope admin untuk melihat Access Logs.'
    } else {
      logsError.value = getErrorMessage(err, 'Gagal memuat Access Logs ExaHome.')
    }
  } finally {
    logsLoading.value = false
  }
}

const handleSwitchTab = async (tab: TabKey) => {
  activeTab.value = tab
  if (tab === 'logs' && isReachable.value) {
    await loadLogs()
  }
}

const handleTestConfig = async () => {
  if (!configForm.base_url.trim()) {
    toast.showWarningToast('URL kosong', 'Masukkan URL tunnel ExaHome terlebih dahulu.')
    return
  }
  isTestingConfig.value = true
  testResult.value = null
  try {
    const res = await exahome.testConnection({
      base_url: configForm.base_url.trim(),
      secret: configForm.secret.trim() || undefined,
      timeout_ms: Number(configForm.timeout_ms) || 10000,
    })
    testResult.value = res
    if (res.reachable && res.authenticated) {
      toast.showSuccessToast('Terhubung!', `ExaHome v${res.version || '-'} (${res.latency_ms} ms)`)
    } else {
      toast.showWarningToast('Koneksi bermasalah', res.error || 'Periksa URL & Access Secret.')
    }
  } catch (err: any) {
    toast.showErrorToast('Test gagal', getErrorMessage(err, 'Tidak dapat menguji koneksi.'))
  } finally {
    isTestingConfig.value = false
  }
}

const handleSaveConfig = async () => {
  if (!configForm.base_url.trim()) {
    toast.showWarningToast('URL kosong', 'Masukkan URL tunnel ExaHome terlebih dahulu.')
    return
  }
  isSavingConfig.value = true
  try {
    const saved = await exahome.saveConfig({
      base_url: configForm.base_url.trim(),
      secret: configForm.secret.trim() || undefined,
      label: configForm.label.trim() || 'Home Server',
      timeout_ms: Number(configForm.timeout_ms) || 10000,
    })
    applyConfigToForm(saved)
    configForm.secret = ''
    testResult.value = null
    showConfigPanel.value = false
    toast.showSuccessToast('Tersimpan', 'Konfigurasi ExaHome disimpan terenkripsi di PostgreSQL.')
    await loadState(true)
    if (activeTab.value === 'logs') await loadLogs()
  } catch (err: any) {
    toast.showErrorToast('Gagal menyimpan', getErrorMessage(err, 'Periksa URL & Secret ExaHome.'))
  } finally {
    isSavingConfig.value = false
  }
}

const handleDeleteConfig = async () => {
  isDeletingConfig.value = true
  try {
    const res = await exahome.deleteConfig()
    applyConfigToForm(res.config)
    configForm.secret = ''
    testResult.value = null
    toast.showInfoToast('Dihapus', res.config.env_fallback_available ? 'Kembali memakai fallback .env.' : 'Konfigurasi ExaHome dihapus.')
    await loadState(true)
  } catch (err: any) {
    toast.showErrorToast('Gagal menghapus', getErrorMessage(err, 'Tidak dapat menghapus konfigurasi.'))
  } finally {
    isDeletingConfig.value = false
  }
}

const resolveRemoteStateValue = (rem: ExaHomeRemote, key: string): string => {
  const norm = key.trim().toLowerCase()
  if (!norm) return ''
  const vals = rem.state?.values || {}
  if (norm === 'power') {
    if (rem.state?.power) return rem.state.power.toUpperCase()
    if (vals.power?.trim()) return vals.power.trim().toUpperCase()
    const pwrBtn = rem.buttons.find((b) => (b.state_key || '').toLowerCase() === 'power' && b.state_default)
    return (pwrBtn?.state_default || 'OFF').toUpperCase()
  }
  const entry = Object.entries(vals).find(([k, v]) => k.toLowerCase() === norm && v.trim() !== '')
  if (entry) return entry[1].trim()
  if (norm === 'temp' && Boolean(rem.ac_protocol) && rem.state?.ac?.temp) {
    return String(rem.state.ac.temp)
  }
  const owner = rem.buttons.find((b) => (b.state_key || '').toLowerCase() === norm && b.state_default)
  return owner?.state_default?.trim() || 'OFF'
}

const getRecordedNumericSlots = (rem: ExaHomeRemote, stateKey: string): number[] => {
  if (!stateKey || !rem.state_codes) return []
  const entry = Object.entries(rem.state_codes).find(([k]) => k.toLowerCase() === stateKey.toLowerCase())
  if (!entry) return []
  const nums = Object.entries(entry[1])
    .filter(([, code]) => Boolean(code && code.trim()))
    .map(([vk]) => Number.parseInt(vk.trim(), 10))
    .filter((n) => Number.isFinite(n))
  return Array.from(new Set(nums)).sort((a, b) => a - b)
}

const getEffectiveSignalMode = (rem: ExaHomeRemote, b: ExaHomeRemoteButton): 'pure' | 'per_state' | 'protocol' => {
  if (b.kind !== 'ir' && b.kind !== 'rf') return 'pure'
  const explicit = (b.signal_mode || '').trim().toLowerCase()
  if (explicit === 'pure' || explicit === 'per_state') return explicit
  const key = ((b.state_key || '').toLowerCase() === 'power' || (!(b.state_key || '').trim() && ['ON', 'OFF', 'TOGGLE'].includes(b.state_power)))
    ? 'power'
    : (b.state_key || '').trim().toLowerCase()
  const isProtoCapable = Boolean(rem.ac_protocol) && b.kind === 'ir' && ['power', 'temp', 'mode', 'fan'].includes(key)
  if (explicit === 'protocol') return isProtoCapable ? 'protocol' : 'pure'
  if (key && rem.state_codes && Object.entries(rem.state_codes).some(([k, m]) => k.toLowerCase() === key && Object.values(m).some((c) => c && c.trim()))) {
    return 'per_state'
  }
  return isProtoCapable ? 'protocol' : 'pure'
}

const getButtonGuard = (rem: ExaHomeRemote, b: ExaHomeRemoteButton) => {
  const reqKey = (b.require_state_key || '').trim()
  if (!b.require_state_always && reqKey) {
    const expected = (b.require_state_value || 'ON').trim()
    const current = resolveRemoteStateValue(rem, reqKey)
    if (current.toLowerCase() !== expected.toLowerCase()) {
      const keyLabel =
        reqKey.toLowerCase() === 'power'
          ? 'Power'
          : rem.buttons.find((x) => (x.state_key || '').toLowerCase() === reqKey.toLowerCase())?.state_label || reqKey
      return {
        disabled: true,
        badgeText: `🔒 ${keyLabel} ${expected}`,
        reason: `Butuh ${keyLabel} = ${expected} (saat ini: ${current})`,
      }
    }
  }
  if (getEffectiveSignalMode(rem, b) === 'per_state' && b.state_type === 'step' && b.state_key) {
    const slots = getRecordedNumericSlots(rem, b.state_key)
    if (slots.length > 0) {
      const minSlot = slots[0]!
      const maxSlot = slots[slots.length - 1]!
      const rawCur = Number.parseInt(resolveRemoteStateValue(rem, b.state_key), 10)
      const cur = Number.isFinite(rawCur) ? rawCur : minSlot
      const step = b.state_step || 1
      const unit = b.state_unit || ''
      if (step > 0 && cur >= maxSlot) {
        return {
          disabled: true,
          badgeText: `Mentok ${maxSlot}${unit}`,
          reason: `Sudah di batas maksimum slot terekam (${minSlot}–${maxSlot}${unit})`,
        }
      }
      if (step < 0 && cur <= minSlot) {
        return {
          disabled: true,
          badgeText: `Mentok ${minSlot}${unit}`,
          reason: `Sudah di batas minimum slot terekam (${minSlot}–${maxSlot}${unit})`,
        }
      }
    }
  }
  return { disabled: false, badgeText: '', reason: '' }
}

const handlePressButton = async (btn: ExaHomeRemoteButton) => {
  if (!selectedRemote.value) return
  const guard = getButtonGuard(selectedRemote.value, btn)
  if (guard.disabled) {
    toast.showWarningToast(`"${btn.label}" nonaktif`, guard.reason)
    return
  }
  pressingButtonId.value = btn.id
  try {
    await exahome.pressButton(selectedRemote.value.id, btn.id)
    toast.showSuccessToast('Terkirim', `Tombol "${btn.label}" dieksekusi.`)
    await loadState(true)
  } catch (err: any) {
    toast.showErrorToast('Gagal kirim', getErrorMessage(err, `Tombol "${btn.label}" gagal dieksekusi.`))
  } finally {
    pressingButtonId.value = ''
  }
}

const sendAcCommand = async (patch: {
  power?: boolean
  temp?: number
  mode?: 'cool' | 'auto' | 'dry' | 'fan' | 'heat'
  fan?: 'auto' | 'low' | 'med' | 'high'
}) => {
  if (!selectedRemote.value) return
  const payload = {
    remote_id: selectedRemote.value.id,
    power: patch.power ?? true,
    temp: Math.min(30, Math.max(17, patch.temp ?? currentAcTemp.value)),
    mode: patch.mode ?? currentAcMode.value,
    fan: patch.fan ?? currentAcFan.value,
  }
  acBusy.value = true
  try {
    await exahome.controlMideaAc(payload)
    toast.showSuccessToast(
      payload.power ? 'AC Updated' : 'AC Dimatikan',
      payload.power ? `${payload.mode.toUpperCase()} ${payload.temp}°C • Fan ${payload.fan}` : 'Perintah OFF terkirim'
    )
    await loadState(true)
  } catch (err: any) {
    toast.showErrorToast('Gagal kontrol AC', getErrorMessage(err, 'Perintah AC gagal dikirim.'))
  } finally {
    acBusy.value = false
  }
}

const handleSyncUiState = async (power: 'ON' | 'OFF') => {
  if (!selectedRemote.value) return
  syncBusy.value = true
  try {
    await exahome.syncRemoteState({
      remote_id: selectedRemote.value.id,
      power,
      mode: power === 'ON' ? `${currentAcMode.value.toUpperCase()} ${currentAcTemp.value}°C` : 'OFF',
    })
    toast.showInfoToast('UI Tersinkron', `Status diubah ke ${power} tanpa mengirim sinyal IR.`)
    await loadState(true)
  } catch (err: any) {
    toast.showErrorToast('Sync gagal', getErrorMessage(err, 'Gagal menyinkronkan status UI.'))
  } finally {
    syncBusy.value = false
  }
}

interface TrackedIndicator {
  key: string
  label: string
  icon: string
  type: ExaHomeButtonStateType
  value: string
  defaultValue: string
  options: string[]
  unit: string
  resetOnPowerOff: boolean
}

const getRemoteLayout = (rem: ExaHomeRemote): ExaHomeLayoutSection[] => {
  const out: ExaHomeLayoutSection[] = []
  for (const s of rem.layout || []) {
    if (DEFAULT_LAYOUT.includes(s) && !out.includes(s)) out.push(s)
  }
  for (const s of DEFAULT_LAYOUT) {
    if (!out.includes(s)) out.push(s)
  }
  return out
}

const getTrackedIndicators = (rem: ExaHomeRemote): TrackedIndicator[] => {
  const map = new Map<string, TrackedIndicator>()
  const vals = rem.state?.values || {}
  for (const b of rem.buttons || []) {
    const stype = b.state_type || 'none'
    if (stype === 'none' || !b.state_key) continue
    const existing = map.get(b.state_key)
    if (!existing) {
      const rawVal =
        b.state_key === 'power'
          ? rem.state?.power || vals.power || b.state_default || 'OFF'
          : b.state_key === 'temp' && Boolean(rem.ac_protocol) && rem.state?.ac?.temp
            ? String(rem.state.ac.temp)
            : vals[b.state_key] ?? b.state_default ?? ''
      map.set(b.state_key, {
        key: b.state_key,
        label: b.state_label || b.label,
        icon: b.icon || '',
        type: stype,
        value: rawVal,
        defaultValue: b.state_default || '',
        options: stype === 'value' && b.state_value ? [b.state_value] : [...(b.state_options || [])],
        unit: b.state_unit || '',
        resetOnPowerOff: Boolean(b.reset_on_power_off),
      })
    } else if (stype === 'value' && b.state_value && !existing.options.includes(b.state_value)) {
      existing.options.push(b.state_value)
      if (b.reset_on_power_off) existing.resetOnPowerOff = true
    } else if (stype === 'cycle' && b.state_options?.length) {
      for (const opt of b.state_options) {
        if (!existing.options.includes(opt)) existing.options.push(opt)
      }
      if (b.reset_on_power_off) existing.resetOnPowerOff = true
    } else if (b.reset_on_power_off) {
      existing.resetOnPowerOff = true
    }
  }
  return Array.from(map.values()).filter(
    (ind) => ind.key !== 'power' && !(Boolean(rem.ac_protocol) && ['temp', 'mode', 'fan'].includes(ind.key))
  )
}

const getButtonBadge = (rem: ExaHomeRemote, b: ExaHomeRemoteButton): { text: string; active: boolean } | null => {
  const stype = b.state_type || 'none'
  if (stype === 'none' || !b.state_key) return null
  const vals = rem.state?.values || {}
  let raw =
    b.state_key === 'power'
      ? rem.state?.power || vals.power || b.state_default || 'OFF'
      : vals[b.state_key] ?? ''
  if (!raw && Boolean(rem.ac_protocol) && rem.state?.ac) {
    if (b.state_key === 'temp') raw = String(rem.state.ac.temp)
    else if (b.state_key === 'mode') raw = rem.state.ac.mode
    else if (b.state_key === 'fan') raw = rem.state.ac.fan
  }
  if (!raw) raw = b.state_default ?? ''
  if (stype === 'value') {
    const match = Boolean(b.state_value && raw.toLowerCase() === b.state_value.toLowerCase())
    return match ? { text: 'AKTIF', active: true } : null
  }
  if (stype === 'toggle') {
    const active = raw.toUpperCase() === 'ON' || raw.toLowerCase() === 'play'
    return { text: raw || 'OFF', active }
  }
  if (stype === 'step') {
    const num = raw || b.state_default || String(b.state_min ?? 0)
    return { text: `${num}${b.state_unit || ''}`, active: false }
  }
  const matchedOpt = (b.state_options || []).find((o) => o.toLowerCase() === raw.toLowerCase())
  const display = matchedOpt || raw
  return display ? { text: display, active: display.toUpperCase() !== 'OFF' } : null
}

const colorDotHex = (val: string): string | null => {
  const map: Record<string, string> = {
    merah: '#ef4444',
    red: '#ef4444',
    hijau: '#22c55e',
    green: '#22c55e',
    biru: '#3b82f6',
    blue: '#3b82f6',
    ungu: '#a855f7',
    purple: '#a855f7',
    kuning: '#eab308',
    warm: '#f59e0b',
    cool: '#38bdf8',
    cyan: '#06b6d4',
    putih: '#f8fafc',
  }
  return map[val.trim().toLowerCase()] || null
}

const openSyncPanel = () => {
  if (!selectedRemote.value) return
  const rem = selectedRemote.value
  const initVals: Record<string, string> = { ...(rem.state?.values || {}) }
  delete initVals.power
  if (rem.ac_protocol) {
    delete initVals.temp
    delete initVals.mode
    delete initVals.fan
  }
  for (const ind of getTrackedIndicators(rem)) {
    if (initVals[ind.key] === undefined) initVals[ind.key] = ind.value || ind.defaultValue || ''
  }
  syncPower.value = rem.state?.power || ''
  syncValues.value = initVals
  syncAc.temp = currentAcTemp.value
  syncAc.mode = currentAcMode.value
  syncAc.fan = currentAcFan.value
  showSyncPanel.value = !showSyncPanel.value
}

const saveFullSync = async () => {
  if (!selectedRemote.value) return
  syncBusy.value = true
  try {
    const cleanVals: Record<string, string> = { ...syncValues.value }
    delete cleanVals.power
    if (selectedRemote.value.ac_protocol) {
      delete cleanVals.temp
      delete cleanVals.mode
      delete cleanVals.fan
    }
    await exahome.syncRemoteState({
      remote_id: selectedRemote.value.id,
      power: syncPower.value,
      values: cleanVals,
      ac: selectedRemote.value.ac_protocol ? { ...syncAc } : undefined,
    })
    showSyncPanel.value = false
    toast.showSuccessToast('Status Real Tersinkron', 'Semua perangkat langsung terupdate via Live Sync.')
    await loadState(true)
  } catch (err: any) {
    toast.showErrorToast('Sync gagal', getErrorMessage(err, 'Gagal menyimpan status real.'))
  } finally {
    syncBusy.value = false
  }
}

const handleResetDefaults = async () => {
  if (!selectedRemote.value) return
  syncBusy.value = true
  try {
    await exahome.syncRemoteState({
      remote_id: selectedRemote.value.id,
      reset_defaults: true,
    })
    showSyncPanel.value = false
    toast.showInfoToast('Reset Default', 'Semua indikator dikembalikan ke nilai default tombol.')
    await loadState(true)
  } catch (err: any) {
    toast.showErrorToast('Gagal reset', getErrorMessage(err, 'Tidak dapat mereset ke default.'))
  } finally {
    syncBusy.value = false
  }
}

const reorderArr = <T,>(arr: T[], from: number, to: number): T[] => {
  const copy = [...arr]
  if (from < 0 || to < 0 || from >= copy.length || to >= copy.length || from === to) return copy
  const [item] = copy.splice(from, 1)
  copy.splice(to, 0, item!)
  return copy
}

const persistLayout = async (nextLayout: ExaHomeLayoutSection[], nextBtnOrder?: string[]) => {
  if (!selectedRemote.value) return
  try {
    await exahome.updateLayout({
      remote_id: selectedRemote.value.id,
      layout: nextLayout,
      button_order: nextBtnOrder,
    })
    toast.showSuccessToast('Layout Tersimpan', 'Urutan langsung tersinkron ke semua perangkat.')
    await loadState(true)
  } catch (err: any) {
    toast.showErrorToast('Gagal simpan layout', getErrorMessage(err, 'Tidak dapat mengubah layout.'))
  }
}

const onDropSection = async (target: ExaHomeLayoutSection) => {
  if (!selectedRemote.value || !dragSection.value || dragSection.value === target) {
    dragSection.value = null
    return
  }
  const cur = getRemoteLayout(selectedRemote.value)
  const next = reorderArr(cur, cur.indexOf(dragSection.value), cur.indexOf(target))
  dragSection.value = null
  await persistLayout(next)
}

const moveSection = async (sec: ExaHomeLayoutSection, delta: -1 | 1) => {
  if (!selectedRemote.value) return
  const cur = getRemoteLayout(selectedRemote.value)
  const idx = cur.indexOf(sec)
  await persistLayout(reorderArr(cur, idx, idx + delta))
}

const onDropButton = async (targetId: string) => {
  if (!selectedRemote.value || !dragBtnId.value || dragBtnId.value === targetId) {
    dragBtnId.value = null
    return
  }
  const ids = selectedRemote.value.buttons.map((b) => b.id)
  const next = reorderArr(ids, ids.indexOf(dragBtnId.value), ids.indexOf(targetId))
  dragBtnId.value = null
  await persistLayout(getRemoteLayout(selectedRemote.value), next)
}

const ensureRealtime = () => {
  if (unsubscribeSse) {
    unsubscribeSse()
    unsubscribeSse = null
  }
  if (!isConfigured.value) return
  unsubscribeSse = exahome.subscribeEvents({
    onEvent: (ev) => {
      state.value = ev.state
      isReachable.value = true
      if (ev.state?.remotes?.length && !ev.state.remotes.some((r) => r.id === selectedRemoteId.value)) {
        selectedRemoteId.value = ev.state.remotes[0]!.id
      }
    },
    onStatus: (connected) => {
      liveConnected.value = connected
    },
  })
}

watch(isConfigured, (val) => {
  if (val) ensureRealtime()
  else {
    unsubscribeSse?.()
    unsubscribeSse = null
    liveConnected.value = false
  }
})

const handleTestDevice = async (dev: ExaHomeDevice) => {
  testingDeviceId.value = dev.id
  try {
    const res = await exahome.testDevice(dev.id)
    deviceTestResults.value[dev.id] = {
      ok: Boolean(res?.ok),
      message: res?.ok
        ? `Online • v${dev.version || '-'}${res?.dps ? ` • ${Object.keys(res.dps).length} DPS` : ''}`
        : res?.error || 'Tidak merespons',
      at: new Date().toLocaleTimeString('id-ID'),
    }
    if (res?.ok) {
      toast.showSuccessToast('Device Online', dev.name)
    } else {
      toast.showWarningToast('Device Offline', res?.error || dev.name)
    }
  } catch (err: any) {
    deviceTestResults.value[dev.id] = {
      ok: false,
      message: getErrorMessage(err, 'Tes koneksi gagal'),
      at: new Date().toLocaleTimeString('id-ID'),
    }
    toast.showErrorToast('Tes gagal', getErrorMessage(err, dev.name))
  } finally {
    testingDeviceId.value = ''
  }
}

onMounted(async () => {
  await loadState(false)
  if (isConfigured.value) ensureRealtime()
})

onBeforeUnmount(() => {
  unsubscribeSse?.()
  unsubscribeSse = null
})
</script>

<template>
  <div class="p-6 sm:p-8 max-w-7xl mx-auto space-y-6">
    <!-- Header -->
    <div class="flex flex-col md:flex-row md:items-center justify-between gap-4">
      <div>
        <div class="flex flex-wrap items-center gap-2.5 mb-1.5">
          <h1 class="text-2xl sm:text-3xl font-black text-white tracking-tight">ExaHome Control</h1>
          <span
            v-if="isReachable"
            class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-mono font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
          >
            <span class="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            Online {{ health?.version ? `v${health.version}` : '' }}
          </span>
          <span
            v-else-if="isConfigured"
            class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-mono font-semibold bg-rose-500/15 text-rose-300 border border-rose-500/30"
          >
            <span class="w-1.5 h-1.5 rounded-full bg-rose-400" />
            Offline
          </span>
          <span
            v-else
            class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-mono font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/30"
          >
            Belum Dikonfigurasi
          </span>

          <span
            v-if="liveConnected"
            class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase tracking-wider bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
          >
            <span class="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            Live Sync
          </span>

          <span
            v-if="auth?.scope"
            class="px-2 py-0.5 rounded-full text-[10px] font-mono uppercase tracking-wider bg-cyan-500/15 text-cyan-300 border border-cyan-500/25"
          >
            scope: {{ auth.scope }}
          </span>
        </div>
        <p class="text-sm text-zinc-400">
          Kontrol AC Midea, remote IR/RF, status perangkat Tuya, dan audit log ExaHome lewat proxy server terenkripsi.
        </p>
      </div>

      <div class="flex items-center gap-2.5 shrink-0">
        <button
          @click="loadState(true)"
          :disabled="isRefreshing || isLoading"
          class="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-sm font-medium text-white transition-all cursor-pointer disabled:opacity-50"
        >
          <Icon name="carbon:renew" size="16" :class="{ 'animate-spin': isRefreshing }" />
          <span>Refresh</span>
        </button>

        <button
          @click="showConfigPanel = !showConfigPanel"
          class="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-sm font-medium transition-all cursor-pointer"
          :class="showConfigPanel
            ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-200'
            : 'bg-white/5 hover:bg-white/10 border-white/10 text-white'"
        >
          <Icon name="carbon:settings-adjust" size="16" />
          <span>Koneksi Tunnel</span>
        </button>
      </div>
    </div>

    <!-- Connection Settings Panel -->
    <Transition
      enter-active-class="transition duration-200 ease-out"
      enter-from-class="opacity-0 -translate-y-2"
      enter-to-class="opacity-100 translate-y-0"
      leave-active-class="transition duration-150 ease-in"
      leave-from-class="opacity-100 translate-y-0"
      leave-to-class="opacity-0 -translate-y-2"
    >
      <div
        v-if="showConfigPanel"
        class="bg-[#141417] border border-white/10 rounded-2xl p-5 sm:p-6 space-y-5"
      >
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-4">
          <div class="flex items-start gap-3">
            <div class="w-9 h-9 rounded-xl bg-cyan-500/15 border border-cyan-500/25 flex items-center justify-center text-cyan-300 shrink-0">
              <Icon name="carbon:cloud-satellite-link" size="18" />
            </div>
            <div>
              <h2 class="text-base font-bold text-white">Konfigurasi Koneksi ExaHome</h2>
              <p class="text-xs text-zinc-400 mt-0.5">
                Access Secret dienkripsi <strong>AES-256-GCM</strong> di PostgreSQL dan tidak pernah dikirim ke browser.
              </p>
            </div>
          </div>

          <div class="flex items-center gap-2 text-[11px] font-mono">
            <span
              v-if="config?.source === 'database'"
              class="px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/25"
            >
              Sumber: PostgreSQL
            </span>
            <span
              v-else-if="config?.source === 'env'"
              class="px-2.5 py-1 rounded-full bg-blue-500/15 text-blue-300 border border-blue-500/25"
            >
              Sumber: Fallback .env
            </span>
            <span
              v-else
              class="px-2.5 py-1 rounded-full bg-white/10 text-zinc-400 border border-white/10"
            >
              Sumber: Belum ada
            </span>
          </div>
        </div>

        <form @submit.prevent="handleSaveConfig" class="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div class="space-y-1.5 md:col-span-2">
            <label class="block text-xs font-semibold uppercase tracking-wider text-zinc-400">
              URL Tunnel ExaHome
            </label>
            <UInput
              v-model="configForm.base_url"
              type="url"
              size="lg"
              icon="carbon:link"
              placeholder="https://home.eka-dev.cloud"
              class="w-full"
              :ui="{ base: 'bg-[#09090b] ring-white/10 text-white placeholder-zinc-500 font-mono focus-visible:ring-cyan-500/60' }"
            />
          </div>

          <div class="space-y-1.5">
            <label class="block text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Access Secret (exh_...)
            </label>
            <UInput
              v-model="configForm.secret"
              :type="showSecret ? 'text' : 'password'"
              size="lg"
              icon="carbon:password"
              :placeholder="config?.has_secret ? `Tersimpan: ${config.secret_hint} (kosongkan jika tidak diubah)` : 'exh_...'"
              class="w-full"
              :ui="{ base: 'bg-[#09090b] ring-white/10 text-white placeholder-zinc-500 font-mono focus-visible:ring-cyan-500/60', trailing: 'pe-1' }"
            >
              <template #trailing>
                <UButton
                  color="neutral"
                  variant="link"
                  size="sm"
                  :icon="showSecret ? 'carbon:view-off' : 'carbon:view'"
                  :aria-label="showSecret ? 'Sembunyikan secret' : 'Tampilkan secret'"
                  @click="showSecret = !showSecret"
                />
              </template>
            </UInput>
          </div>

          <div class="grid grid-cols-2 gap-3">
            <div class="space-y-1.5">
              <label class="block text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Label Server
              </label>
              <UInput
                v-model="configForm.label"
                type="text"
                size="lg"
                icon="carbon:tag"
                placeholder="Home Server"
                class="w-full"
                :ui="{ base: 'bg-[#09090b] ring-white/10 text-white placeholder-zinc-500 focus-visible:ring-cyan-500/60' }"
              />
            </div>

            <div class="space-y-1.5">
              <label class="block text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Timeout (ms)
              </label>
              <UInput
                v-model.number="configForm.timeout_ms"
                type="number"
                size="lg"
                icon="carbon:time"
                :min="2000"
                :max="30000"
                :step="500"
                class="w-full"
                :ui="{ base: 'bg-[#09090b] ring-white/10 text-white font-mono focus-visible:ring-cyan-500/60' }"
              />
            </div>
          </div>

          <!-- Inline Test Result -->
          <div
            v-if="testResult"
            class="md:col-span-2 rounded-xl border px-4 py-3 text-xs flex flex-wrap items-center justify-between gap-2"
            :class="testResult.reachable && testResult.authenticated
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
              : 'bg-amber-500/10 border-amber-500/30 text-amber-200'"
          >
            <div class="flex items-center gap-2">
              <Icon
                :name="testResult.reachable && testResult.authenticated ? 'carbon:checkmark-filled' : 'carbon:warning-filled'"
                size="16"
              />
              <span v-if="testResult.reachable && testResult.authenticated">
                Terhubung ke ExaHome <strong>v{{ testResult.version || '-' }}</strong>
                • Latency <strong>{{ testResult.latency_ms }} ms</strong>
                • Secret <strong>{{ testResult.secret_name || '-' }}</strong>
                (scope: <strong>{{ testResult.scope || '-' }}</strong>)
              </span>
              <span v-else>
                {{ testResult.error || 'Gagal terhubung ke server ExaHome.' }}
                ({{ testResult.latency_ms }} ms)
              </span>
            </div>
          </div>

          <div class="md:col-span-2 flex flex-wrap items-center justify-between gap-3 pt-1">
            <div class="flex flex-wrap items-center gap-2.5">
              <button
                type="submit"
                :disabled="isSavingConfig"
                class="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-zinc-950 font-semibold text-sm transition-all cursor-pointer disabled:opacity-50"
              >
                <Icon :name="isSavingConfig ? 'carbon:renew' : 'carbon:save'" size="16" :class="{ 'animate-spin': isSavingConfig }" />
                <span>Simpan Koneksi</span>
              </button>

              <button
                type="button"
                @click="handleTestConfig"
                :disabled="isTestingConfig"
                class="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-white font-medium text-sm transition-all cursor-pointer disabled:opacity-50"
              >
                <Icon :name="isTestingConfig ? 'carbon:renew' : 'carbon:connection-signal'" size="16" :class="{ 'animate-spin': isTestingConfig }" />
                <span>Test Koneksi</span>
              </button>
            </div>

            <button
              v-if="config?.source === 'database'"
              type="button"
              @click="handleDeleteConfig"
              :disabled="isDeletingConfig"
              class="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium text-rose-300 hover:bg-rose-500/10 border border-rose-500/20 transition-all cursor-pointer disabled:opacity-50"
            >
              <Icon name="carbon:trash-can" size="14" />
              <span>Hapus Config DB</span>
            </button>
          </div>
        </form>
      </div>
    </Transition>

    <!-- Initial Skeleton Loading -->
    <div v-if="isLoading" class="space-y-4">
      <div class="flex gap-2">
        <div class="h-10 w-28 rounded-xl bg-white/5 animate-pulse" />
        <div class="h-10 w-28 rounded-xl bg-white/5 animate-pulse" />
        <div class="h-10 w-32 rounded-xl bg-white/5 animate-pulse" />
      </div>
      <div class="h-56 rounded-2xl bg-white/5 animate-pulse" />
      <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div v-for="n in 4" :key="n" class="h-24 rounded-2xl bg-white/5 animate-pulse" />
      </div>
    </div>

    <!-- Unreachable / Error Banner -->
    <div
      v-else-if="connectionError"
      class="bg-rose-500/10 border border-rose-500/25 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
    >
      <div class="flex items-start gap-3">
        <Icon name="carbon:warning-alt" size="20" class="text-rose-300 shrink-0 mt-0.5" />
        <div>
          <p class="text-sm font-bold text-rose-200">Server ExaHome Tidak Terjangkau</p>
          <p class="text-xs text-rose-200/80 mt-0.5">{{ connectionError }}</p>
        </div>
      </div>
      <div class="flex items-center gap-2 shrink-0">
        <button
          @click="showConfigPanel = true"
          class="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-medium cursor-pointer"
        >
          Ubah URL / Secret
        </button>
        <button
          @click="loadState(true)"
          class="px-3.5 py-2 rounded-xl bg-rose-500 hover:bg-rose-400 text-zinc-950 text-xs font-semibold cursor-pointer"
        >
          Coba Lagi
        </button>
      </div>
    </div>

    <!-- Empty Prompt when not configured -->
    <div
      v-else-if="!isConfigured"
      class="bg-[#141417] border border-dashed border-white/15 rounded-2xl p-10 text-center space-y-2"
    >
      <div class="w-12 h-12 rounded-2xl bg-cyan-500/15 border border-cyan-500/25 flex items-center justify-center text-cyan-300 mx-auto">
        <Icon name="carbon:home" size="24" />
      </div>
      <h3 class="text-base font-bold text-white">Hubungkan Server ExaHome Kamu</h3>
      <p class="text-xs text-zinc-400 max-w-md mx-auto">
        Masukkan URL Cloudflare Tunnel ExaHome dan Access Secret (berscope <code class="font-mono text-cyan-300">control</code> atau <code class="font-mono text-cyan-300">admin</code>) pada panel di atas.
      </p>
    </div>

    <!-- Main Control Area -->
    <template v-else-if="isReachable">
      <!-- Tabs -->
      <div class="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
        <div class="flex items-center gap-2">
          <button
            @click="handleSwitchTab('remotes')"
            class="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-all cursor-pointer"
            :class="activeTab === 'remotes' ? 'bg-white text-zinc-950 font-semibold' : 'text-zinc-400 hover:text-white hover:bg-white/5'"
          >
            <Icon name="carbon:remote-control" size="16" />
            <span>Remotes ({{ remotes.length }})</span>
          </button>

          <button
            @click="handleSwitchTab('devices')"
            class="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-all cursor-pointer"
            :class="activeTab === 'devices' ? 'bg-white text-zinc-950 font-semibold' : 'text-zinc-400 hover:text-white hover:bg-white/5'"
          >
            <Icon name="carbon:iot-connect" size="16" />
            <span>Devices ({{ devices.length }})</span>
          </button>

          <button
            @click="handleSwitchTab('logs')"
            class="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-all cursor-pointer"
            :class="activeTab === 'logs' ? 'bg-white text-zinc-950 font-semibold' : 'text-zinc-400 hover:text-white hover:bg-white/5'"
          >
            <Icon name="carbon:document-view" size="16" />
            <span>Access Logs</span>
          </button>
        </div>

        <span v-if="config?.label" class="text-xs font-mono text-zinc-500">
          {{ config.label }} • {{ config.base_url }}
        </span>
      </div>

      <!-- TAB: REMOTES -->
      <div v-if="activeTab === 'remotes'" class="space-y-5">
        <div v-if="remotes.length === 0" class="bg-[#141417] border border-white/10 rounded-2xl p-10 text-center">
          <p class="text-sm font-semibold text-white">Belum ada remote di ExaHome</p>
          <p class="text-xs text-zinc-400 mt-1">Tambahkan remote terlebih dahulu dari aplikasi desktop atau web ExaHome.</p>
        </div>

        <template v-else>
          <!-- Remote selector pills -->
          <div class="flex flex-wrap gap-2">
            <button
              v-for="rem in remotes"
              :key="rem.id"
              @click="selectedRemoteId = rem.id"
              class="inline-flex items-center gap-2 px-4 py-2 rounded-xl border text-sm font-medium transition-all cursor-pointer"
              :class="selectedRemote?.id === rem.id
                ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-200'
                : 'bg-[#141417] border-white/10 text-zinc-400 hover:text-white hover:border-white/20'"
            >
              <span class="text-base">{{ rem.icon || '🎛️' }}</span>
              <span>{{ rem.name }}</span>
              <span
                v-if="rem.state?.power"
                class="text-[10px] font-mono px-1.5 py-0.5 rounded-full"
                :class="rem.state.power === 'ON' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-zinc-700/60 text-zinc-300'"
              >
                {{ rem.state.power }}
              </span>
            </button>
          </div>

          <template v-if="selectedRemote">
            <!-- Remote Toolbar -->
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex items-center gap-2.5">
                <span class="text-xl">{{ selectedRemote.icon || '🎛️' }}</span>
                <h2 class="text-lg font-bold text-white">{{ selectedRemote.name }}</h2>
              </div>
              <div class="flex flex-wrap items-center gap-2">
                <button
                  @click="editLayoutMode = !editLayoutMode"
                  class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer transition-all"
                  :class="editLayoutMode
                    ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200'
                    : 'bg-white/5 hover:bg-white/10 border-white/10 text-zinc-300'"
                >
                  <Icon name="carbon:draggable" size="14" />
                  <span>{{ editLayoutMode ? 'Selesai Atur Layout' : 'Atur Layout' }}</span>
                </button>
                <button
                  @click="openSyncPanel"
                  class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-zinc-200 cursor-pointer"
                >
                  <Icon name="carbon:sync-settings" size="14" />
                  <span>Sync Real</span>
                </button>
              </div>
            </div>

            <!-- Inline Dynamic Sync Real Panel -->
            <div
              v-if="showSyncPanel"
              class="bg-[#141417] border border-cyan-500/35 rounded-2xl p-5 space-y-4"
            >
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 class="text-sm font-bold text-white">Koreksi Status Real (Tanpa Kirim IR)</h3>
                  <p class="text-xs text-zinc-400">Perubahan langsung disiarkan real-time ke PC, Mac, &amp; HP lain.</p>
                </div>
                <button
                  @click="showSyncPanel = false"
                  class="text-zinc-400 hover:text-white cursor-pointer"
                >
                  <Icon name="carbon:close" size="18" />
                </button>
              </div>

              <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div class="space-y-2">
                  <p class="text-[11px] font-mono uppercase text-zinc-400">Power Utama</p>
                  <div class="flex gap-2">
                    <button
                      v-for="p in (['ON', 'OFF'] as const)"
                      :key="p"
                      type="button"
                      @click="() => {
                        syncPower = p
                        if (p === 'OFF' && selectedRemote) {
                          for (const ind of getTrackedIndicators(selectedRemote)) {
                            if (ind.resetOnPowerOff) {
                              syncValues[ind.key] = ind.defaultValue || 'OFF'
                            }
                          }
                        }
                      }"
                      class="flex-1 px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer"
                      :class="syncPower === p
                        ? p === 'ON'
                          ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                          : 'bg-rose-500/20 border-rose-400/50 text-rose-200'
                        : 'bg-[#09090b] border-white/10 text-zinc-400'"
                    >
                      {{ p }}
                    </button>
                  </div>
                </div>

                <div v-if="selectedRemote.ac_protocol" class="space-y-2">
                  <p class="text-[11px] font-mono uppercase text-zinc-400">AC Real ({{ syncAc.temp }}°C • {{ syncAc.mode }} • {{ syncAc.fan }})</p>
                  <div class="flex items-center gap-2">
                    <button
                      type="button"
                      @click="syncAc.temp = Math.max(17, syncAc.temp - 1)"
                      class="w-9 h-9 rounded-lg bg-[#09090b] border border-white/10 text-white font-bold cursor-pointer"
                    >−</button>
                    <span class="font-mono font-bold text-white w-12 text-center">{{ syncAc.temp }}°C</span>
                    <button
                      type="button"
                      @click="syncAc.temp = Math.min(30, syncAc.temp + 1)"
                      class="w-9 h-9 rounded-lg bg-[#09090b] border border-white/10 text-white font-bold cursor-pointer"
                    >+</button>
                    <select
                      v-model="syncAc.mode"
                      class="px-2 py-2 rounded-lg bg-[#09090b] border border-white/10 text-xs text-white"
                    >
                      <option v-for="m in acModes" :key="m.key" :value="m.key">{{ m.label }}</option>
                    </select>
                    <select
                      v-model="syncAc.fan"
                      class="px-2 py-2 rounded-lg bg-[#09090b] border border-white/10 text-xs text-white"
                    >
                      <option v-for="f in acFans" :key="f.key" :value="f.key">{{ f.label }}</option>
                    </select>
                  </div>
                </div>
              </div>

              <div v-if="getTrackedIndicators(selectedRemote).length" class="space-y-2.5 pt-2 border-t border-white/10">
                <p class="text-[11px] font-mono uppercase text-zinc-400">Status Real Tiap Tombol</p>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div
                    v-for="ind in getTrackedIndicators(selectedRemote)"
                    :key="ind.key"
                    class="bg-[#09090b] border border-white/10 rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2"
                  >
                    <span class="text-xs font-semibold text-zinc-200">
                      {{ ind.icon ? `${ind.icon} ` : '' }}{{ ind.label }}
                    </span>

                    <div v-if="ind.type === 'toggle'" class="flex gap-1">
                      <button
                        v-for="opt in ['ON', 'OFF']"
                        :key="opt"
                        type="button"
                        @click="syncValues[ind.key] = opt"
                        class="px-2.5 py-1 rounded-lg text-[10px] font-mono font-bold border cursor-pointer"
                        :class="(syncValues[ind.key] || ind.defaultValue || 'OFF').toUpperCase() === opt
                          ? opt === 'ON'
                            ? 'bg-emerald-500 text-zinc-950 border-emerald-400'
                            : 'bg-zinc-600 text-white border-zinc-500'
                          : 'border-white/10 text-zinc-400'"
                      >{{ opt }}</button>
                    </div>

                    <div v-else-if="ind.options.length" class="flex flex-wrap justify-end gap-1">
                      <button
                        v-for="opt in ind.options"
                        :key="opt"
                        type="button"
                        @click="syncValues[ind.key] = opt"
                        class="px-2 py-0.5 rounded-full text-[10px] font-mono border cursor-pointer"
                        :class="(syncValues[ind.key] || ind.defaultValue || '').toLowerCase() === opt.toLowerCase()
                          ? 'bg-cyan-500 text-zinc-950 border-cyan-400 font-bold'
                          : 'border-white/10 text-zinc-400'"
                      >{{ opt }}</button>
                    </div>

                    <input
                      v-else
                      v-model="syncValues[ind.key]"
                      type="text"
                      class="w-20 px-2 py-1 rounded-lg bg-[#141417] border border-white/10 text-xs font-mono text-white text-right"
                    />
                  </div>
                </div>
              </div>

              <div class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10">
                <button
                  type="button"
                  @click="handleResetDefaults"
                  :disabled="syncBusy"
                  class="px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-200 text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  Reset ke Default
                </button>
                <div class="flex gap-2">
                  <button
                    type="button"
                    @click="handleSyncUiState('OFF')"
                    :disabled="syncBusy"
                    class="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-rose-500/15 border border-white/10 text-xs font-mono text-zinc-300 cursor-pointer"
                  >Quick OFF</button>
                  <button
                    type="button"
                    @click="saveFullSync"
                    :disabled="syncBusy"
                    class="px-4 py-1.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-zinc-950 text-xs font-bold cursor-pointer disabled:opacity-50"
                  >Simpan &amp; Siarkan</button>
                </div>
              </div>
            </div>

            <!-- Modular Drag & Drop Sections -->
            <template v-for="(sec, secIdx) in getRemoteLayout(selectedRemote)" :key="sec">
              <div
                v-if="(sec !== 'ac' || selectedRemote.ac_protocol === 'midea') && (sec !== 'history' || selectedRemote.state?.history?.length)"
                :draggable="editLayoutMode"
                @dragstart="dragSection = sec"
                @dragover.prevent="editLayoutMode && undefined"
                @drop.prevent="onDropSection(sec)"
                class="space-y-2 rounded-2xl transition-all"
                :class="[
                  editLayoutMode ? 'p-3 border border-dashed border-cyan-500/40 bg-cyan-500/[0.03]' : '',
                  dragSection === sec ? 'opacity-50' : '',
                ]"
              >
                <div v-if="editLayoutMode" class="flex items-center justify-between text-[11px] font-mono uppercase tracking-wider text-cyan-300">
                  <span class="flex items-center gap-1.5 cursor-grab">
                    <Icon name="carbon:draggable" size="14" />
                    {{ SECTION_LABELS[sec] }}
                  </span>
                  <div class="flex gap-1">
                    <button
                      type="button"
                      :disabled="secIdx === 0"
                      @click="moveSection(sec, -1)"
                      class="p-1 rounded bg-white/5 hover:bg-white/10 disabled:opacity-30 cursor-pointer"
                    ><Icon name="carbon:arrow-up" size="12" /></button>
                    <button
                      type="button"
                      :disabled="secIdx === getRemoteLayout(selectedRemote).length - 1"
                      @click="moveSection(sec, 1)"
                      class="p-1 rounded bg-white/5 hover:bg-white/10 disabled:opacity-30 cursor-pointer"
                    ><Icon name="carbon:arrow-down" size="12" /></button>
                  </div>
                </div>

                <!-- SECTION: STATUS REAL & INDIKATOR -->
                <div v-if="sec === 'status'" class="bg-[#141417] border border-white/10 rounded-2xl p-4 space-y-3">
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <div class="flex flex-wrap items-center gap-2">
                      <span
                        class="text-[11px] font-mono font-bold px-2.5 py-0.5 rounded-full border"
                        :class="selectedRemote.state?.power === 'ON'
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                          : 'bg-zinc-700/40 text-zinc-300 border-white/10'"
                      >
                        Power: {{ selectedRemote.state?.power || 'OFF' }}
                      </span>
                      <span
                        v-if="selectedRemote.ac_protocol === 'midea'"
                        class="text-[11px] font-mono font-bold px-2.5 py-0.5 rounded-full bg-cyan-500/15 text-cyan-300 border border-cyan-500/25"
                      >
                        {{ currentAcTemp }}°C • {{ currentAcMode.toUpperCase() }} • Fan {{ currentAcFan }}
                      </span>
                      <span class="text-xs text-zinc-400">
                        Terakhir: {{ selectedRemote.state?.last_label || 'Belum ada aksi' }}
                        <span v-if="selectedRemote.state?.updated_at" class="text-zinc-500">
                          • {{ formatTime(selectedRemote.state.updated_at) }}
                        </span>
                      </span>
                    </div>
                  </div>

                  <div v-if="getTrackedIndicators(selectedRemote).length" class="flex flex-wrap gap-2 pt-2 border-t border-white/10">
                    <button
                      v-for="ind in getTrackedIndicators(selectedRemote)"
                      :key="ind.key"
                      type="button"
                      @click="openSyncPanel"
                      class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border cursor-pointer transition"
                      :class="(ind.type === 'toggle'
                        ? ind.value.toUpperCase() === 'ON' || ind.value.toLowerCase() === 'play'
                        : Boolean(ind.value && ind.value.toUpperCase() !== 'OFF'))
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                        : 'bg-[#09090b] text-zinc-400 border-white/10'"
                    >
                      <span
                        v-if="ind.key === 'color' && colorDotHex(ind.value)"
                        class="w-2.5 h-2.5 rounded-full border border-white/40"
                        :style="{ backgroundColor: colorDotHex(ind.value)! }"
                      />
                      <span v-else-if="ind.icon">{{ ind.icon }}</span>
                      <span>{{ ind.label }}:</span>
                      <span class="font-mono font-bold">{{ ind.value || ind.defaultValue || '-' }}{{ ind.value && ind.unit ? ind.unit : '' }}</span>
                    </button>
                  </div>
                </div>

                <!-- SECTION: SMART MIDEA AC -->
                <div
                  v-else-if="sec === 'ac'"
                  class="bg-[#141417] border border-cyan-500/25 rounded-2xl p-5 sm:p-6 space-y-5"
                >
                  <div class="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div class="flex items-center gap-2">
                        <Icon name="carbon:temperature-celsius" size="20" class="text-cyan-400" />
                        <h3 class="text-base font-bold text-white">Smart AC Controller ({{ selectedRemote.ac_protocol.toUpperCase() }})</h3>
                      </div>
                      <p class="text-xs text-zinc-400 mt-0.5">Protokol 48-bit presisi ±1°C (17°C – 30°C)</p>
                    </div>

                    <div class="flex items-center gap-2">
                      <button
                        @click="sendAcCommand({ power: true })"
                        :disabled="acBusy"
                        class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer disabled:opacity-50"
                        :class="isAcOn
                          ? 'bg-emerald-500 text-zinc-950'
                          : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/25'"
                      >
                        <Icon :name="acBusy ? 'carbon:renew' : 'carbon:power'" size="14" :class="{ 'animate-spin': acBusy }" />
                        <span>ON</span>
                      </button>
                      <button
                        @click="sendAcCommand({ power: false })"
                        :disabled="acBusy"
                        class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-rose-500/15 text-rose-300 border border-rose-500/30 hover:bg-rose-500/25 transition-all cursor-pointer disabled:opacity-50"
                      >
                        <Icon name="carbon:power" size="14" />
                        <span>OFF</span>
                      </button>
                    </div>
                  </div>

                  <div class="grid grid-cols-1 lg:grid-cols-3 gap-4 items-center">
                    <div class="bg-[#09090b] border border-white/10 rounded-2xl p-5 flex items-center justify-between gap-4">
                      <button
                        @click="sendAcCommand({ power: true, temp: currentAcTemp - 1 })"
                        :disabled="acBusy || currentAcTemp <= 17"
                        class="w-12 h-12 rounded-xl bg-white/5 hover:bg-cyan-500/20 border border-white/10 flex items-center justify-center text-white text-xl font-bold cursor-pointer disabled:opacity-40"
                        aria-label="Turunkan suhu"
                      >−</button>
                      <div class="text-center">
                        <p class="text-4xl font-black font-mono text-white tracking-tight">
                          {{ currentAcTemp }}°<span class="text-xl text-cyan-400">C</span>
                        </p>
                        <p class="text-[11px] font-mono uppercase text-zinc-400 mt-1">
                          {{ currentAcMode }} • Fan {{ currentAcFan }}
                        </p>
                      </div>
                      <button
                        @click="sendAcCommand({ power: true, temp: currentAcTemp + 1 })"
                        :disabled="acBusy || currentAcTemp >= 30"
                        class="w-12 h-12 rounded-xl bg-white/5 hover:bg-cyan-500/20 border border-white/10 flex items-center justify-center text-white text-xl font-bold cursor-pointer disabled:opacity-40"
                        aria-label="Naikkan suhu"
                      >+</button>
                    </div>

                    <div class="space-y-2">
                      <p class="text-[11px] font-mono uppercase tracking-wider text-zinc-400">Mode</p>
                      <div class="grid grid-cols-2 gap-2">
                        <button
                          v-for="m in acModes"
                          :key="m.key"
                          @click="sendAcCommand({ power: true, mode: m.key })"
                          :disabled="acBusy"
                          class="flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border text-xs font-semibold transition-all cursor-pointer disabled:opacity-50"
                          :class="currentAcMode === m.key && isAcOn
                            ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200'
                            : 'bg-[#09090b] border-white/10 text-zinc-300 hover:border-white/25'"
                        >
                          <Icon :name="m.icon" size="15" />
                          <span>{{ m.label }}</span>
                        </button>
                      </div>
                    </div>

                    <div class="space-y-2">
                      <p class="text-[11px] font-mono uppercase tracking-wider text-zinc-400">Fan Speed</p>
                      <div class="grid grid-cols-2 gap-2">
                        <button
                          v-for="f in acFans"
                          :key="f.key"
                          @click="sendAcCommand({ power: true, fan: f.key })"
                          :disabled="acBusy"
                          class="px-3 py-2.5 rounded-xl border text-xs font-semibold transition-all cursor-pointer disabled:opacity-50"
                          :class="currentAcFan === f.key && isAcOn
                            ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                            : 'bg-[#09090b] border-white/10 text-zinc-300 hover:border-white/25'"
                        >{{ f.label }}</button>
                      </div>
                    </div>
                  </div>
                </div>

                <!-- SECTION: BUTTONS GRID -->
                <div v-else-if="sec === 'buttons'" class="space-y-3">
                  <div
                    v-if="!selectedRemote.buttons?.length"
                    class="bg-[#141417] border border-white/10 rounded-2xl p-8 text-center text-xs text-zinc-400"
                  >
                    Belum ada tombol tersimpan pada remote ini.
                  </div>

                  <div
                    v-else
                    class="grid gap-3"
                    :style="{ gridTemplateColumns: `repeat(${selectedRemote.columns || 3}, minmax(0, 1fr))` }"
                  >
                    <button
                      v-for="btn in selectedRemote.buttons"
                      :key="btn.id"
                      :draggable="editLayoutMode"
                      @dragstart.stop="dragBtnId = btn.id"
                      @dragover.prevent.stop="editLayoutMode && undefined"
                      @drop.prevent.stop="onDropButton(btn.id)"
                      @click="!editLayoutMode && handlePressButton(btn)"
                      :disabled="!editLayoutMode && (Boolean(pressingButtonId) || getButtonGuard(selectedRemote, btn).disabled)"
                      :title="!editLayoutMode && getButtonGuard(selectedRemote, btn).disabled ? getButtonGuard(selectedRemote, btn).reason : undefined"
                      class="relative p-4 rounded-2xl border text-left transition-all flex flex-col justify-between gap-3 min-h-[104px]"
                      :class="[
                        buttonColorClasses(btn.color),
                        btn.span === 2 ? 'col-span-2' : '',
                        editLayoutMode ? 'cursor-grab border-dashed border-cyan-400/40' : getButtonGuard(selectedRemote, btn).disabled ? 'opacity-45 grayscale-[30%] cursor-not-allowed' : 'cursor-pointer active:scale-[0.98] disabled:opacity-60',
                        dragBtnId === btn.id ? 'opacity-50' : '',
                        !getButtonGuard(selectedRemote, btn).disabled && selectedRemote.state?.last_button_id === btn.id ? 'ring-1 ring-cyan-400/60' : '',
                        !getButtonGuard(selectedRemote, btn).disabled && getButtonBadge(selectedRemote, btn)?.active ? 'ring-1 ring-emerald-400/60' : '',
                      ]"
                    >
                      <div class="flex items-start justify-between gap-2">
                        <span class="text-2xl leading-none">{{ btn.icon || '🔘' }}</span>
                        <div class="flex flex-wrap justify-end items-center gap-1">
                          <span
                            v-if="!editLayoutMode && getButtonGuard(selectedRemote, btn).disabled"
                            class="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded-full bg-zinc-900/80 text-amber-300 border border-amber-400/35"
                          >
                            {{ getButtonGuard(selectedRemote, btn).badgeText }}
                          </span>
                          <span
                            v-if="getButtonBadge(selectedRemote, btn)"
                            class="text-[9px] font-mono font-bold uppercase px-1.5 py-0.5 rounded-full"
                            :class="getButtonBadge(selectedRemote, btn)?.active
                              ? 'bg-emerald-500 text-zinc-950'
                              : 'bg-white/10 text-zinc-300'"
                          >
                            {{ getButtonBadge(selectedRemote, btn)?.text }}
                          </span>
                          <span
                            class="text-[9px] font-mono uppercase px-1.5 py-0.5 rounded-full border"
                            :class="kindBadgeClass(btn.kind)"
                          >{{ btn.kind }}</span>
                        </div>
                      </div>
                      <div class="flex items-center justify-between gap-2">
                        <span class="text-sm font-bold leading-snug truncate">{{ btn.label }}</span>
                        <Icon
                          v-if="pressingButtonId === btn.id"
                          name="carbon:renew"
                          size="14"
                          class="animate-spin shrink-0 text-cyan-300"
                        />
                      </div>
                    </button>
                  </div>
                </div>

                <!-- SECTION: HISTORY -->
                <div v-else-if="sec === 'history'" class="bg-[#141417] border border-white/10 rounded-2xl p-4 space-y-2.5">
                  <p class="text-xs font-semibold uppercase tracking-wider text-zinc-400">Riwayat Terakhir</p>
                  <div class="flex flex-wrap gap-2">
                    <div
                      v-for="(h, idx) in selectedRemote.state.history.slice(0, 8)"
                      :key="idx"
                      class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#09090b] border border-white/10 text-[11px] font-mono text-zinc-300"
                    >
                      <span>{{ h.icon || '•' }}</span>
                      <span>{{ h.label }}</span>
                      <span v-if="h.source === 'sync'" class="text-amber-400">(sync)</span>
                      <span class="text-zinc-500">{{ formatTime(h.at) }}</span>
                    </div>
                  </div>
                </div>
              </div>
            </template>
          </template>
        </template>
      </div>

      <!-- TAB: DEVICES -->
      <div v-else-if="activeTab === 'devices'" class="space-y-4">
        <div v-if="devices.length === 0" class="bg-[#141417] border border-white/10 rounded-2xl p-10 text-center">
          <p class="text-sm font-semibold text-white">Belum ada perangkat Tuya terdaftar</p>
        </div>

        <div v-else class="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div
            v-for="dev in devices"
            :key="dev.id"
            class="bg-[#141417] border border-white/10 rounded-2xl p-5 flex flex-col gap-4"
          >
            <div class="flex items-start justify-between gap-3">
              <div class="min-w-0">
                <h3 class="text-base font-bold text-white truncate">{{ dev.name }}</h3>
                <p class="text-xs font-mono text-zinc-400 mt-0.5">{{ dev.ip }} • v{{ dev.version }}</p>
                <p class="text-[11px] font-mono text-zinc-500 truncate mt-0.5">ID: {{ dev.id }}</p>
              </div>
              <span
                class="text-[10px] font-mono px-2.5 py-0.5 rounded-full border shrink-0"
                :class="dev.has_key
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                  : 'bg-amber-500/15 text-amber-300 border-amber-500/30'"
              >
                {{ dev.has_key ? 'Key Ready' : 'No Key' }}
              </span>
            </div>

            <div class="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/10">
              <div class="text-xs font-mono">
                <span v-if="deviceTestResults[dev.id]" :class="deviceTestResults[dev.id]!.ok ? 'text-emerald-300' : 'text-rose-300'">
                  {{ deviceTestResults[dev.id]!.message }} ({{ deviceTestResults[dev.id]!.at }})
                </span>
                <span v-else class="text-zinc-500">Control Type {{ dev.control_type }}</span>
              </div>

              <button
                @click="handleTestDevice(dev)"
                :disabled="testingDeviceId === dev.id"
                class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-medium text-white cursor-pointer disabled:opacity-50"
              >
                <Icon :name="testingDeviceId === dev.id ? 'carbon:renew' : 'carbon:flash'" size="14" :class="{ 'animate-spin': testingDeviceId === dev.id }" />
                <span>Tes LAN</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- TAB: ACCESS LOGS -->
      <div v-else-if="activeTab === 'logs'" class="space-y-4">
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div class="bg-[#141417] border border-white/10 rounded-2xl p-4">
            <p class="text-[11px] font-mono uppercase text-zinc-400">Total Hits</p>
            <p class="text-2xl font-black font-mono text-white mt-1">{{ logStats.total }}</p>
          </div>
          <div class="bg-[#141417] border border-white/10 rounded-2xl p-4">
            <p class="text-[11px] font-mono uppercase text-zinc-400">Authorized</p>
            <p class="text-2xl font-black font-mono text-emerald-300 mt-1">{{ logStats.ok_count }}</p>
          </div>
          <div class="bg-[#141417] border border-white/10 rounded-2xl p-4">
            <p class="text-[11px] font-mono uppercase text-zinc-400">Denied</p>
            <p class="text-2xl font-black font-mono text-rose-300 mt-1">{{ logStats.denied_count }}</p>
          </div>
          <div class="bg-[#141417] border border-white/10 rounded-2xl p-4">
            <p class="text-[11px] font-mono uppercase text-zinc-400">Rate Limited</p>
            <p class="text-2xl font-black font-mono text-amber-300 mt-1">{{ logStats.rate_limited_count }}</p>
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-2.5">
          <select
            v-model="logStatusFilter"
            @change="loadLogs"
            class="px-3 py-2 rounded-xl bg-[#141417] border border-white/10 text-xs font-mono text-white focus:outline-none focus:border-cyan-500/50"
          >
            <option value="ALL">Semua Status</option>
            <option value="OK">OK</option>
            <option value="UNAUTHORIZED">UNAUTHORIZED</option>
            <option value="FORBIDDEN">FORBIDDEN</option>
            <option value="RATE_LIMITED">RATE_LIMITED</option>
          </select>

          <UInput
            v-model="logSearch"
            @keyup.enter="loadLogs"
            type="text"
            size="md"
            icon="carbon:search"
            placeholder="Cari IP / path / secret..."
            class="flex-1 min-w-[200px]"
            :ui="{ base: 'bg-[#141417] ring-white/10 text-white placeholder-zinc-500 focus-visible:ring-cyan-500/50' }"
          />

          <button
            @click="loadLogs"
            :disabled="logsLoading"
            class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-medium text-white cursor-pointer disabled:opacity-50"
          >
            <Icon name="carbon:renew" size="14" :class="{ 'animate-spin': logsLoading }" />
            <span>Muat Ulang</span>
          </button>
        </div>

        <div
          v-if="logsError"
          class="bg-amber-500/10 border border-amber-500/25 rounded-2xl p-4 text-xs text-amber-200 flex items-center gap-2"
        >
          <Icon name="carbon:information" size="16" class="shrink-0" />
          <span>{{ logsError }}</span>
        </div>

        <div v-else-if="logsLoading" class="space-y-2">
          <div v-for="n in 5" :key="n" class="h-11 rounded-xl bg-white/5 animate-pulse" />
        </div>

        <div v-else class="bg-[#141417] border border-white/10 rounded-2xl overflow-x-auto">
          <table class="w-full text-left text-xs">
            <thead class="bg-white/[0.03] text-zinc-400 font-mono uppercase text-[10px]">
              <tr>
                <th class="px-4 py-3">Waktu</th>
                <th class="px-4 py-3">IP / Negara</th>
                <th class="px-4 py-3">Aksi</th>
                <th class="px-4 py-3">Status</th>
                <th class="px-4 py-3">Secret</th>
                <th class="px-4 py-3 text-right">Latency</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-white/5">
              <tr v-if="logs.length === 0">
                <td colspan="6" class="px-4 py-8 text-center text-zinc-500">Belum ada access log.</td>
              </tr>
              <tr v-for="entry in logs" :key="entry.id" class="hover:bg-white/[0.02]">
                <td class="px-4 py-2.5 font-mono text-zinc-400 whitespace-nowrap">{{ formatTime(entry.ts) }}</td>
                <td class="px-4 py-2.5 font-mono text-zinc-200 whitespace-nowrap">
                  {{ entry.client_ip }}
                  <span v-if="entry.country" class="text-zinc-500 ml-1">{{ entry.country }}</span>
                </td>
                <td class="px-4 py-2.5 text-zinc-200">
                  <span class="font-medium">{{ entry.action }}</span>
                  <span class="block font-mono text-[10px] text-zinc-500">{{ entry.method }} {{ entry.path }}</span>
                </td>
                <td class="px-4 py-2.5 whitespace-nowrap">
                  <span class="px-2 py-0.5 rounded-full text-[10px] font-mono border" :class="logStatusClass(entry.auth_status)">
                    {{ entry.auth_status }} ({{ entry.status_code }})
                  </span>
                </td>
                <td class="px-4 py-2.5 font-mono text-zinc-400 whitespace-nowrap">{{ entry.secret_name || '-' }}</td>
                <td class="px-4 py-2.5 font-mono text-zinc-400 text-right whitespace-nowrap">{{ entry.latency_ms }} ms</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </template>
  </div>
</template>
