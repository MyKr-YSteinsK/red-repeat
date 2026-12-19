import type { RegisterSWOptions } from 'vite-plugin-pwa/types'
import { buildInfo } from '../release/build-info'
import { compareSemVer } from '../release/semver'
import { createServiceWorkerRegistrationOptions } from './register-service-worker-options'
import { fetchVersionProbe, type RemoteBuildInfo } from './version-probe'

export type UpdateStatus =
  | 'checking'
  | 'available'
  | 'installing'
  | 'ready-next-launch'
  | 'up-to-date'
  | 'error'

export interface UpdateSnapshot {
  status: UpdateStatus
  remote?: RemoteBuildInfo
  error?: string
  failure?: 'installation'
  checkedAt?: number
}

export type RegisterServiceWorker = (
  options?: RegisterSWOptions,
) => unknown

export interface UpdateManager {
  getSnapshot(): UpdateSnapshot
  subscribe(listener: () => void): () => void
  register(registerSW: RegisterServiceWorker): void
  checkForUpdate(options?: { manual?: boolean }): Promise<UpdateSnapshot>
}

export interface UpdateManagerOptions {
  fetchImpl?: typeof fetch
  now?: () => number
  checkIntervalMs?: number
  locationHref?: () => string
  onVisibilityChange?: (listener: () => void) => () => void
}

const DEFAULT_CHECK_INTERVAL_MS = 5 * 60 * 1000
const SERVICE_WORKER_UPDATE_TIMEOUT_MS = 15 * 1000

export function createUpdateManager(
  options: UpdateManagerOptions = {},
): UpdateManager {
  return new UpdateManagerImpl(options)
}

export function describeUpdateStatus(snapshot: UpdateSnapshot): string {
  if (snapshot.status === 'checking') {
    return '正在后台检查…'
  }
  if (snapshot.status === 'available') {
    const remote = snapshot.remote
    return remote && compareSemVer(remote.version, buildInfo.version) > 0
      ? `发现新版本 ${remote.version}`
      : '发现同版本的新构建'
  }
  if (snapshot.status === 'installing' || snapshot.status === 'ready-next-launch') {
    const { remote } = snapshot
    const ready = snapshot.status === 'ready-next-launch'
    if (remote && compareSemVer(remote.version, buildInfo.version) > 0) {
      return ready
        ? `新版本 ${remote.version} 已准备，下次重新打开后生效`
        : `发现新版本 ${remote.version}，正在后台准备…`
    }
    if (remote?.version === buildInfo.version && remote.commit !== buildInfo.commit) {
      return ready
        ? '新构建已准备，下次重新打开后生效'
        : '发现同版本的新构建，正在后台准备…'
    }
    return ready ? '更新已准备，下次重新打开后生效' : '正在后台准备更新…'
  }
  if (snapshot.status === 'error') {
    return snapshot.failure === 'installation'
      ? '更新未完成。可重试，当前版本仍可用。'
      : '检查失败（当前 App 不受影响）'
  }
  return snapshot.checkedAt !== undefined ? '当前已是最新版本' : '尚未检查'
}

class UpdateManagerImpl implements UpdateManager {
  private snapshot: UpdateSnapshot = {
    status: 'up-to-date',
  }

  private readonly listeners = new Set<() => void>()
  private readonly fetchImpl: typeof fetch
  private readonly now: () => number
  private readonly checkIntervalMs: number
  private readonly locationHref: () => string
  private readonly onVisibilityChange: (listener: () => void) => () => void
  private registration: ServiceWorkerRegistration | undefined
  private registered = false
  private observed: ServiceWorker[] = []
  private lastAutomaticCheckAt = Number.NEGATIVE_INFINITY
  private checkPromise: Promise<UpdateSnapshot> | undefined
  private probeSequence = 0
  private updateRequestSequence = 0

  constructor(options: UpdateManagerOptions) {
    this.fetchImpl = options.fetchImpl ?? ((input, init) => globalThis.fetch(input, init))
    this.now = options.now ?? (() => Date.now())
    this.checkIntervalMs = options.checkIntervalMs ?? DEFAULT_CHECK_INTERVAL_MS
    this.locationHref = options.locationHref ?? (() => getDefaultLocationHref())
    this.onVisibilityChange = options.onVisibilityChange ?? defaultVisibilitySubscription
  }

  getSnapshot = (): UpdateSnapshot => this.snapshot

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  register(registerSW: RegisterServiceWorker): void {
    if (this.registered) {
      return
    }

    this.registered = true
    this.onVisibilityChange(() => {
      void this.checkForUpdate()
    })

    try {
      registerSW(
        createServiceWorkerRegistrationOptions({
          onNeedRefresh: () => {
            // A plugin hint may precede registration or arrive after a replacement.
            if (this.registration) this.syncRegistrationState()
            else this.showWorker('ready-next-launch')
          },
          // Reflect controller changes without taking over or reloading a page.
          onNeedReload: () => {
            if (this.registration) this.syncRegistrationState()
          },
          onRegisteredSW: (_scriptUrl, registration) => {
            this.observeRegistration(registration)
            void this.checkForUpdate()
          },
          onRegisterError: (error) => this.handleError(error),
        }),
      )
      void this.checkForUpdate()
    } catch (error) {
      this.handleError(error)
    }
  }

  checkForUpdate({ manual = false }: { manual?: boolean } = {}): Promise<UpdateSnapshot> {
    const currentTime = this.now()
    if (!manual && currentTime - this.lastAutomaticCheckAt < this.checkIntervalMs) {
      return Promise.resolve(this.snapshot)
    }
    // An install can fail while version.json is still pending. A retry must
    // start a new check, and the old probe must not finish it or change its UI.
    if (this.checkPromise && !(manual && this.snapshot.status === 'error')) {
      return this.checkPromise
    }

    if (!manual) {
      this.lastAutomaticCheckAt = currentTime
    }
    if (!this.workerStatus) {
      this.publish({ status: 'checking', error: undefined, failure: undefined })
    }

    const sequence = ++this.probeSequence
    const promise = this.performCheck(sequence).finally(() => {
      if (sequence === this.probeSequence) this.checkPromise = undefined
    })
    this.checkPromise = promise
    return promise
  }

  private async performCheck(sequence: number): Promise<UpdateSnapshot> {
    this.requestBackgroundUpdate()
    const [result] = await Promise.allSettled([fetchVersionProbe({
      fetchImpl: this.fetchImpl,
      locationHref: this.locationHref(),
      cacheBust: `${this.now()}-${sequence}`,
    })])

    if (sequence !== this.probeSequence || this.snapshot.status === 'error') {
      return this.snapshot
    }
    if (result.status === 'rejected') {
      this.handleError(result.reason)
      return this.snapshot
    }

    this.publish({
      status: this.workerStatus ?? probeStatus(result.value),
      remote: result.value,
      checkedAt: this.now(),
      error: undefined,
      failure: undefined,
    })
    return this.snapshot
  }

  private requestBackgroundUpdate(): void {
    const registration = this.registration
    if (!registration || registration.waiting) return

    const requestSequence = ++this.updateRequestSequence
    const updatePromise = Promise.resolve().then(() => registration.update())
    void withTimeout(updatePromise, SERVICE_WORKER_UPDATE_TIMEOUT_MS).catch((error) => {
      if (requestSequence === this.updateRequestSequence) this.handleError(error)
    })
  }

  private observeRegistration(registration: ServiceWorkerRegistration | undefined): void {
    if (registration !== this.registration) {
      this.updateRequestSequence++
      this.registration?.removeEventListener('updatefound', this.syncRegistrationState)
      this.watchWorkers([])
      this.registration = registration
      registration?.addEventListener('updatefound', this.syncRegistrationState)
    }
    this.syncRegistrationState()
  }

  private watchWorkers(next: ServiceWorker[]): void {
    for (const worker of this.observed) {
      if (!next.includes(worker)) worker.removeEventListener('statechange', this.syncRegistrationState)
    }
    for (const worker of next) {
      if (!this.observed.includes(worker)) worker.addEventListener('statechange', this.syncRegistrationState)
    }
    this.observed = next
  }

  private syncRegistrationState = (): void => {
    const { active, installing, waiting } = this.registration ?? {}
    const failed = this.observed.some(worker => worker.state === 'redundant')
    // A first install also passes through installed. Only a different,
    // active incumbent can keep a new worker waiting for old tabs to close.
    const pending = [installing, waiting].filter((worker): worker is ServiceWorker =>
      !!worker && worker !== active && (worker.state === 'installing' || worker.state === 'installed'),
    )
    this.watchWorkers(pending)
    if (active && waiting && waiting !== active && waiting.state === 'installed') {
      this.showWorker('ready-next-launch')
    } else if (active && pending.length) {
      this.showWorker('installing')
    } else if (failed && !pending.length) {
      this.publish({
        status: 'error',
        failure: 'installation',
        error: '浏览器未能完成应用安装。请检查网络连接后重试。',
        checkedAt: this.now(),
      })
    } else if (this.workerStatus) {
      this.publish({ status: probeStatus(this.snapshot.remote) })
    }
  }

  private get workerStatus() {
    const { status } = this.snapshot
    return status === 'ready-next-launch' || status === 'installing' ? status : undefined
  }

  private showWorker(status: 'installing' | 'ready-next-launch'): void {
    if (status !== this.snapshot.status) {
      this.publish({ status, error: undefined, failure: undefined })
    }
  }

  private handleError(error: unknown): void {
    if (this.workerStatus || this.snapshot.failure === 'installation') return
    this.publish({
      status: 'error',
      error: describeError(error),
      checkedAt: this.now(),
    })
  }

  private publish(patch: Partial<UpdateSnapshot>): void {
    this.snapshot = Object.freeze({ ...this.snapshot, ...patch })
    this.listeners.forEach((listener) => listener())
  }
}

function probeStatus(remote?: RemoteBuildInfo): 'available' | 'up-to-date' {
  if (!remote) return 'up-to-date'
  const comparison = compareSemVer(remote.version, buildInfo.version)
  return comparison > 0 || (comparison === 0 && remote.commit !== buildInfo.commit)
    ? 'available'
    : 'up-to-date'
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : '未知更新错误'
}

function getDefaultLocationHref(): string {
  if (typeof window !== 'undefined') {
    return window.location.href
  }
  return 'http://localhost/'
}

function defaultVisibilitySubscription(listener: () => void): () => void {
  if (typeof document === 'undefined') {
    return () => undefined
  }

  const handleVisibilityChange = (): void => {
    if (document.visibilityState === 'visible') {
      listener()
    }
  }
  document.addEventListener('visibilitychange', handleVisibilityChange)
  return () => document.removeEventListener('visibilitychange', handleVisibilityChange)
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timeout: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_resolve, reject) => {
        timeout = setTimeout(() => {
          reject(new Error('等待 Service Worker 后台检查超时'))
        }, timeoutMs)
      }),
    ])
  } finally {
    if (timeout) {
      clearTimeout(timeout)
    }
  }
}

export const updateManager = createUpdateManager()

export function getUpdateManager(): UpdateManager {
  return updateManager
}
