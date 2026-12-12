import { EventEmitter } from 'node:events'
import log from 'electron-log'
import { HikvisionClient, type ResolvedHikvisionConfig } from './HikvisionClient'
import { HikvisionEventStream } from './eventStream'
import { computeCatchUpRange, toIsapiDateTime } from './isapiTime'
import {
  getConfigSummary,
  getLastEventSyncTime,
  getResolvedConfig,
  saveConfig,
  setLastEventSyncTime
} from './configStore'
import type {
  HikvisionAttendanceEvent,
  HikvisionCatchUpResult,
  HikvisionDeviceConfigInput,
  HikvisionDeviceConfigSummary,
  HikvisionEnrollFacePayload,
  HikvisionEventSearchRange,
  HikvisionResult,
  HikvisionStatus
} from '../../../shared/hikvision-types'

interface DeviceInfoResponse {
  DeviceInfo?: {
    deviceName?: string
    model?: string
    serialNumber?: string
    firmwareVersion?: string
  }
}

interface AcsEventInfo {
  major?: number | string
  minor?: number | string
  time?: string
  employeeNoString?: string
  name?: string
  currentVerifyMode?: string
  attendanceStatus?: string
}

interface AcsEventSearchResponse {
  AcsEvent: {
    searchID: string
    responseStatusStrg: 'OK' | 'MORE' | 'NO_MATCHES'
    numOfMatches: number | string
    totalMatches: number | string
    // A device replying in XML collapses a single result down to one object instead of a
    // one-element array (XML has no native array type) — always read this through `toArray()`.
    InfoList?: AcsEventInfo[] | AcsEventInfo
  }
}

/** Coerces XML's "one item is just an object, not a one-element array" quirk into a real array. */
function toArray<T>(value: T[] | T | undefined): T[] {
  if (value === undefined) return []
  return Array.isArray(value) ? value : [value]
}

/** Numeric fields come through as strings from XML responses (see HikvisionClient's `parseTagValue: false`) and as real numbers from JSON ones — this accepts either. */
function toNumber(value: number | string | undefined): number | undefined {
  if (value === undefined) return undefined
  const n = Number(value)
  return Number.isFinite(n) ? n : undefined
}

function nowIso(): string {
  return new Date().toISOString()
}

/**
 * Orchestrates the Hikvision ISAPI integration end to end: connection lifecycle, the live
 * event stream, historical event search, and face enrollment. A thin layer over
 * HikvisionClient/HikvisionEventStream/configStore — this is what main/ipc.ts talks to.
 *
 * Emits: 'status' (HikvisionStatus) and 'attendance-event' (HikvisionAttendanceEvent).
 */
class HikvisionService extends EventEmitter {
  private client: HikvisionClient | null = null
  private eventStream: HikvisionEventStream | null = null
  private status: HikvisionStatus = { state: 'disconnected', updatedAt: nowIso() }

  getConfigSummary(): HikvisionDeviceConfigSummary | null {
    return getConfigSummary()
  }

  saveConfig(input: HikvisionDeviceConfigInput): void {
    saveConfig(input)
  }

  getStatus(): HikvisionStatus {
    return this.status
  }

  private setStatus(patch: Partial<HikvisionStatus>): void {
    this.status = { ...this.status, ...patch, updatedAt: nowIso() }
    this.emit('status', this.status)
  }

  private buildClient(config: ResolvedHikvisionConfig): HikvisionClient {
    return new HikvisionClient(config)
  }

  private async fetchDeviceInfo(
    client: HikvisionClient
  ): Promise<DeviceInfoResponse['DeviceInfo']> {
    const info = await client.requestJson<DeviceInfoResponse>(
      'GET',
      '/ISAPI/System/deviceInfo?format=json'
    )
    return info.DeviceInfo
  }

  /**
   * Tries a connection without touching the persisted config or the live connection state.
   * When `input` is given (the Settings form's current values), it's tested as-is — using
   * the saved password only if the form's password field was left blank — so editing the
   * host/port/username and testing immediately reflects what's on screen, not stale saved values.
   */
  async testConnection(input?: HikvisionDeviceConfigInput): Promise<HikvisionResult> {
    const saved = getResolvedConfig()
    const config: ResolvedHikvisionConfig | null = input
      ? {
          host: input.host,
          port: input.port,
          useHttps: input.useHttps,
          username: input.username,
          password: input.password || saved?.password || ''
        }
      : saved

    if (!config || !config.password) {
      return { ok: false, message: 'No saved device configuration and no password provided.' }
    }

    try {
      const client = this.buildClient(config)
      const deviceInfo = await this.fetchDeviceInfo(client)
      return {
        ok: true,
        message: deviceInfo?.model
          ? `Connected to ${deviceInfo.model} (${deviceInfo.serialNumber ?? 'unknown S/N'}).`
          : 'Connected successfully.'
      }
    } catch (err) {
      return { ok: false, message: (err as Error).message }
    }
  }

  async connect(): Promise<HikvisionResult> {
    const config = getResolvedConfig()
    if (!config) {
      this.setStatus({ state: 'error', error: 'No device configured yet.' })
      return { ok: false, message: 'No device configured yet.' }
    }

    this.setStatus({ state: 'connecting' })

    try {
      const client = this.buildClient(config)
      const deviceInfo = await this.fetchDeviceInfo(client)
      this.client = client

      this.eventStream?.stop()
      const stream = new HikvisionEventStream(client)
      // No checkpoint here: a live event can arrive while nobody is signed in to handle it, so
      // only the renderer's catch-up (see catchUpMissedEvents) moves the checkpoint.
      stream.on('event', (event: HikvisionAttendanceEvent) => this.emit('attendance-event', event))
      stream.on('connected', () => log.info('[hikvision] Event stream connected'))
      stream.on('disconnected', (err?: Error) => {
        if (err) log.warn('[hikvision] Event stream dropped, reconnecting:', err.message)
      })
      stream.start()
      this.eventStream = stream

      this.setStatus({
        state: 'connected',
        deviceModel: deviceInfo?.model,
        serialNumber: deviceInfo?.serialNumber,
        firmwareVersion: deviceInfo?.firmwareVersion,
        error: undefined
      })
      return { ok: true, message: 'Connected.' }
    } catch (err) {
      this.client = null
      this.setStatus({ state: 'error', error: (err as Error).message })
      return { ok: false, message: (err as Error).message }
    }
  }

  disconnect(): void {
    this.eventStream?.stop()
    this.eventStream = null
    this.client = null
    this.setStatus({ state: 'disconnected', error: undefined })
  }

  /** Reconnects automatically on app startup if a device was previously configured. */
  async connectIfConfigured(): Promise<void> {
    if (getResolvedConfig()) {
      const result = await this.connect()
      if (!result.ok) log.warn('[hikvision] Auto-connect on startup failed:', result.message)
    }
  }

  /**
   * Reads the terminal's own event log for every scan since the saved checkpoint: the scans the
   * live stream couldn't deliver because the app was closed, nobody was signed in yet, or the
   * stream had dropped. Called by the renderer (useHikvisionAttendanceBridge) once it can actually
   * record attendance; it doesn't move the checkpoint. The renderer calls commitEventSync with
   * `syncedThrough` after it has handled the events, so a failed or unhandled catch-up is retried
   * next time instead of being skipped for good.
   */
  async catchUpMissedEvents(): Promise<HikvisionCatchUpResult> {
    const { start, end } = computeCatchUpRange(getLastEventSyncTime(), new Date())
    try {
      const events = await this.searchAttendanceEvents({
        startTime: start.toISOString(),
        endTime: end.toISOString()
      })
      events.sort((a, b) => (Date.parse(a.time) || 0) - (Date.parse(b.time) || 0))
      if (events.length > 0) {
        log.info(
          `[hikvision] Catch-up read ${events.length} scan(s) from ${start.toISOString()} to ${end.toISOString()}`
        )
      }
      return { events, syncedThrough: end.toISOString() }
    } catch (err) {
      log.error('[hikvision] Catch-up from the terminal event log failed:', err)
      throw err
    }
  }

  /** Moves the catch-up checkpoint forward (never back) once the renderer has handled a catch-up. */
  commitEventSync(syncedThrough: string): void {
    const next = Date.parse(syncedThrough)
    if (!Number.isFinite(next)) return
    const current = Date.parse(getLastEventSyncTime() ?? '')
    if (Number.isFinite(current) && current >= next) return
    setLastEventSyncTime(new Date(next).toISOString())
  }

  /**
   * Pages through the device's stored access-control event log for a time range: how scans made
   * while the app was closed are recovered (the live stream only covers events while connected).
   */
  async searchAttendanceEvents(
    range: HikvisionEventSearchRange
  ): Promise<HikvisionAttendanceEvent[]> {
    if (!this.client) throw new Error('Not connected to the device.')
    const client = this.client
    const start = new Date(range.startTime)
    const end = new Date(range.endTime)
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
      throw new Error('Invalid event search range.')
    }

    try {
      return await this.searchAcsEvents(client, toIsapiDateTime(start), toIsapiDateTime(end))
    } catch (err) {
      // Most firmware takes local time with an offset; some only take bare local time. Try that
      // once before giving up, rather than failing every catch-up the way UTC "Z" times did.
      if (!/startTime|endTime|badJsonContent/i.test((err as Error).message)) throw err
      log.warn('[hikvision] Event search rejected the time format, retrying without an offset')
      return await this.searchAcsEvents(
        client,
        toIsapiDateTime(start, false),
        toIsapiDateTime(end, false)
      )
    }
  }

  private async searchAcsEvents(
    client: HikvisionClient,
    startTime: string,
    endTime: string
  ): Promise<HikvisionAttendanceEvent[]> {
    const results: HikvisionAttendanceEvent[] = []
    let position = 0
    const pageSize = 30
    const searchID = crypto.randomUUID()

    for (let page = 0; page < 200; page += 1) {
      const response = await client.requestJson<AcsEventSearchResponse>(
        'POST',
        '/ISAPI/AccessControl/AcsEvent?format=json',
        {
          AcsEventCond: {
            searchID,
            searchResultPosition: position,
            maxResults: pageSize,
            major: 0,
            minor: 0,
            startTime,
            endTime
          }
        }
      )

      const info = response.AcsEvent
      for (const item of toArray(info.InfoList)) {
        if (!item.employeeNoString) continue
        results.push({
          employeeNo: item.employeeNoString,
          name: item.name,
          time: item.time ?? nowIso(),
          verifyMode: item.currentVerifyMode,
          major: toNumber(item.major),
          minor: toNumber(item.minor),
          attendanceStatus: item.attendanceStatus
        })
      }

      if (info.responseStatusStrg !== 'MORE') break
      // Advance by what the device actually returned: many terminals cap a page below maxResults,
      // and stepping a full pageSize would skip the scans in between.
      const returned = toNumber(info.numOfMatches) ?? toArray(info.InfoList).length
      if (returned <= 0) break
      position += returned
    }

    return results
  }

  /**
   * Registers an employee's face on the terminal: creates/updates their UserInfo record, then
   * uploads the face image. ISAPI field names here follow Hikvision's commonly-documented
   * AccessControl/FDLib shapes but haven't been verified against this exact device/firmware —
   * if this fails, check `GET /ISAPI/AccessControl/capabilities?format=json` on the terminal
   * for the exact schema it expects and adjust accordingly.
   */
  async enrollFace(payload: HikvisionEnrollFacePayload): Promise<HikvisionResult> {
    if (!this.client) return { ok: false, message: 'Not connected to the device.' }
    const client = this.client

    try {
      await client.requestJson('PUT', '/ISAPI/AccessControl/UserInfo/Record?format=json', {
        UserInfo: {
          employeeNo: payload.employeeNo,
          name: payload.name,
          userType: 'normal',
          Valid: {
            enable: true,
            beginTime: '2020-01-01T00:00:00',
            endTime: '2037-12-31T23:59:59',
            timeType: 'local'
          }
        }
      })
    } catch (err) {
      log.warn(
        '[hikvision] UserInfo/Record failed (may already exist, continuing to face upload):',
        (err as Error).message
      )
    }

    try {
      const imageBuffer = Buffer.from(payload.faceImageBase64, 'base64')
      await client.requestMultipart(
        'POST',
        '/ISAPI/Intelligent/FDLib/FaceDataRecord?format=json',
        'FaceDataRecord',
        { faceLibType: 'blackFD', FDID: '1', FPID: payload.employeeNo },
        {
          name: 'img',
          filename: `${payload.employeeNo}.jpg`,
          contentType: 'image/jpeg',
          data: imageBuffer
        }
      )
      return { ok: true, message: `Face enrolled for ${payload.name}.` }
    } catch (err) {
      return { ok: false, message: `Face upload failed: ${(err as Error).message}` }
    }
  }
}

export const hikvisionService = new HikvisionService()
