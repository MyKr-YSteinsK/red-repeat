import { describe, expect, it, vi } from 'vitest'
import { buildInfo } from '../release/build-info'
import {
  createUpdateManager,
  describeUpdateStatus,
  type RegisterServiceWorker,
} from './update-manager'

const newerVersion = nextPatchVersion(buildInfo.version)

describe('PWA update manager', () => {
  it('does not mistake the first installation for an update, even briefly', async () => {
    const registration = new TestRegistration()
    registration.active = null
    const worker = registration.installing = new FakeServiceWorker()
    const manager = createUpdateManager({ fetchImpl: probeFetch(buildInfo.version, buildInfo.commit) })
    const seen: string[] = []
    manager.subscribe(() => seen.push(manager.getSnapshot().status))
    const callbacks = attach(manager, registration)
    await manager.checkForUpdate({ manual: true })

    registration.complete(worker)
    callbacks.onNeedRefresh?.()
    registration.active = worker
    registration.waiting = null
    worker.move('activating')
    worker.move('activated')
    callbacks.onNeedReload?.()
    callbacks.onNeedRefresh?.()

    expect(seen).not.toContain('ready-next-launch')
    expect(seen).not.toContain('installing')
    expect(manager.getSnapshot().status).toBe('up-to-date')
  })

  it('tracks updatefound, failed install, and a real waiting retry without plugin hints', async () => {
    const registration = new TestRegistration()
    const manager = createUpdateManager({ fetchImpl: probeFetch(buildInfo.version, 'next-build') })
    const callbacks = attach(manager, registration)
    await manager.checkForUpdate({ manual: true })
    const failed = registration.start()
    expect(manager.getSnapshot().status).toBe('installing')
    expect(describeUpdateStatus(manager.getSnapshot())).toBe('发现同版本的新构建，正在后台准备…')
    registration.fail(failed)
    callbacks.onNeedRefresh?.()
    expect(manager.getSnapshot()).toMatchObject({ status: 'error', failure: 'installation' })
    expect(describeUpdateStatus(manager.getSnapshot())).toBe('更新未完成。可重试，当前版本仍可用。')

    await manager.checkForUpdate({ manual: true })
    expect(manager.getSnapshot().status).toBe('available')
    const retry = registration.start()
    expect(manager.getSnapshot().status).toBe('installing')
    registration.complete(retry)
    expect(manager.getSnapshot()).toMatchObject({ status: 'ready-next-launch', error: undefined })
    expect(describeUpdateStatus(manager.getSnapshot())).toBe('新构建已准备，下次重新打开后生效')
    expect(registration.update).toHaveBeenCalledTimes(2)
  })

  it('keeps an actual installation ahead of a matching probe and then a failed probe', async () => {
    const registration = new TestRegistration()
    const probe = probeFetch(buildInfo.version, buildInfo.commit)
    const manager = createUpdateManager({ fetchImpl: probe })
    attach(manager, registration)
    const worker = registration.start()
    await manager.checkForUpdate({ manual: true })
    expect(manager.getSnapshot().status).toBe('installing')
    registration.complete(worker)
    probe.mockRejectedValueOnce(new Error('offline'))
    await manager.checkForUpdate({ manual: true })
    expect(manager.getSnapshot().status).toBe('ready-next-launch')
    expect(registration.update).toHaveBeenCalledTimes(1)
  })

  it('does not erase a failed installation with a late successful version response', async () => {
    const registration = new TestRegistration()
    const probe = deferred<Response>()
    const manager = createUpdateManager({ fetchImpl: () => probe.promise })
    attach(manager, registration)
    const check = manager.checkForUpdate({ manual: true })
    registration.fail(registration.start())
    probe.resolve(await probeFetch(newerVersion, 'another-build')('/'))
    await check
    expect(manager.getSnapshot()).toMatchObject({ status: 'error', failure: 'installation' })
  })

  it('allows manual retry ahead of the stale probe and ignores its late failure', async () => {
    const registration = new TestRegistration()
    const old = deferred<Response>()
    const fetchImpl = probeFetch(newerVersion, 'retry-build').mockReturnValueOnce(old.promise)
    const manager = createUpdateManager({ fetchImpl })
    attach(manager, registration)
    const check = manager.checkForUpdate({ manual: true })
    registration.fail(registration.start())
    const retry = manager.checkForUpdate({ manual: true })
    expect(fetchImpl).toHaveBeenCalledTimes(2)
    const worker = registration.start()
    await retry
    expect(describeUpdateStatus(manager.getSnapshot())).toBe(`发现新版本 ${newerVersion}，正在后台准备…`)
    registration.complete(worker)
    old.reject(new Error('stale check'))
    await check
    expect(describeUpdateStatus(manager.getSnapshot())).toBe(`新版本 ${newerVersion} 已准备，下次重新打开后生效`)
  })

  it('follows worker replacement, with no readiness from an obsolete worker or callback', async () => {
    const registration = new TestRegistration()
    const manager = createUpdateManager({ fetchImpl: probeFetch(buildInfo.version, buildInfo.commit) })
    const callbacks = attach(manager, registration)
    await manager.checkForUpdate({ manual: true })
    const obsolete = registration.start()
    const current = registration.start()
    obsolete.move('redundant')
    callbacks.onNeedRefresh?.()
    expect(manager.getSnapshot().status).toBe('installing')
    registration.complete(current)
    expect(manager.getSnapshot().status).toBe('ready-next-launch')
    registration.waiting = null
    registration.active = current
    current.move('activating')
    current.move('activated')
    callbacks.onNeedReload?.()
    expect(manager.getSnapshot().status).toBe('up-to-date')
  })

  it('detaches old registrations and ignores their late update rejection', async () => {
    const old = new TestRegistration()
    const update = deferred<void>()
    old.update.mockReturnValueOnce(update.promise)
    const manager = createUpdateManager({ fetchImpl: probeFetch(buildInfo.version, buildInfo.commit) })
    const callbacks = attach(manager, old)
    await manager.checkForUpdate({ manual: true })
    const previous = old.start()
    const current = new TestRegistration()
    callbacks.onRegisteredSW?.('/sw.js', current.asRegistration())
    old.fail(previous)
    old.complete(old.start())
    update.reject(new Error('old registration'))
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(manager.getSnapshot().status).toBe('up-to-date')
    current.complete(current.start())
    expect(manager.getSnapshot().status).toBe('ready-next-launch')
  })

  it('reports the current production build as up to date', async () => {
    const manager = createUpdateManager({
      fetchImpl: probeFetch(buildInfo.version, buildInfo.commit),
      locationHref: () => 'https://example.test/red-repeat/#settings',
      now: () => 100,
    })

    await expect(manager.checkForUpdate({ manual: true })).resolves.toMatchObject({
      status: 'up-to-date',
      remote: { version: buildInfo.version, commit: buildInfo.commit },
    })
    expect(describeUpdateStatus(manager.getSnapshot())).toBe('当前已是最新版本')
  })

  it('does not block the version probe on a stalled Service Worker update', async () => {
    const registration = new TestRegistration()
    registration.update.mockReturnValue(new Promise<void>(() => undefined))
    const manager = createUpdateManager({
      fetchImpl: probeFetch(buildInfo.version, buildInfo.commit),
      locationHref: () => 'https://example.test/red-repeat/#settings',
    })

    attach(manager, registration)

    await expect(manager.checkForUpdate({ manual: true })).resolves.toMatchObject({
      status: 'up-to-date',
      remote: { version: buildInfo.version, commit: buildInfo.commit },
    })
  })

  it('reports a newer SemVer and a same-version build as available until a worker starts', async () => {
    const newer = createUpdateManager({
      fetchImpl: probeFetch(newerVersion, 'abcdef123456'),
      locationHref: () => 'https://example.test/',
    })
    await newer.checkForUpdate({ manual: true })
    expect(newer.getSnapshot()).toMatchObject({
      status: 'available',
      remote: { version: newerVersion },
    })
    expect(describeUpdateStatus(newer.getSnapshot())).toBe(`发现新版本 ${newerVersion}`)
    expect(describeUpdateStatus({ ...newer.getSnapshot(), status: 'ready-next-launch' }))
      .toBe(`新版本 ${newerVersion} 已准备，下次重新打开后生效`)

    const rebuilt = createUpdateManager({
      fetchImpl: probeFetch(buildInfo.version, 'different123'),
      locationHref: () => 'https://example.test/',
    })
    await rebuilt.checkForUpdate({ manual: true })
    expect(rebuilt.getSnapshot()).toMatchObject({
      status: 'available',
      remote: { version: buildInfo.version, commit: 'different123' },
    })
    expect(describeUpdateStatus(rebuilt.getSnapshot())).toBe('发现同版本的新构建')
    expect(describeUpdateStatus({ ...rebuilt.getSnapshot(), status: 'ready-next-launch' }))
      .toBe('新构建已准备，下次重新打开后生效')
  })

  it('exposes a waiting worker as ready for the next launch without skipWaiting or reload', () => {
    let callbacks: Parameters<RegisterServiceWorker>[0] | undefined
    const updateServiceWorker = vi.fn(async () => undefined)
    const manager = createUpdateManager({
      fetchImpl: probeFetch(buildInfo.version, buildInfo.commit),
      locationHref: () => 'https://example.test/',
    })

    manager.register((options) => {
      callbacks = options
      return updateServiceWorker
    })
    callbacks?.onNeedRefresh?.()
    callbacks?.onNeedReload?.()

    expect(manager.getSnapshot()).toMatchObject({ status: 'ready-next-launch' })
    expect(describeUpdateStatus(manager.getSnapshot())).toBe(
      '更新已准备，下次重新打开后生效',
    )
    expect(updateServiceWorker).not.toHaveBeenCalled()
  })

  it('tracks an installing worker until the browser exposes it as waiting', () => {
    const registration = new TestRegistration()
    const worker = registration.start()
    const manager = createUpdateManager({
      fetchImpl: probeFetch(buildInfo.version, buildInfo.commit),
      locationHref: () => 'https://example.test/',
    })

    const callbacks = attach(manager, registration)
    expect(manager.getSnapshot().status).toBe('installing')
    registration.complete(worker)
    callbacks?.onNeedRefresh?.()

    expect(manager.getSnapshot().status).toBe('ready-next-launch')
  })

  it('manual checks only probe and schedule background registration.update', async () => {
    const registration = new TestRegistration()
    const manager = createUpdateManager({
      fetchImpl: probeFetch(newerVersion, 'abcdef123456'),
      locationHref: () => 'https://example.test/',
    })

    attach(manager, registration)
    await manager.checkForUpdate({ manual: true })
    await Promise.resolve()

    expect(registration.update).toHaveBeenCalled()
    expect(manager.getSnapshot().status).toBe('available')
  })

  it('keeps registration update failures in the non-blocking Settings state', async () => {
    const manager = createUpdateManager({
      fetchImpl: probeFetch(buildInfo.version, buildInfo.commit),
      locationHref: () => 'https://example.test/',
    })
    const registration = new TestRegistration()
    registration.update.mockRejectedValue(new Error('registration update failed'))

    attach(manager, registration)
    await manager.checkForUpdate({ manual: true })
    await Promise.resolve()
    await Promise.resolve()

    expect(manager.getSnapshot()).toMatchObject({
      status: 'error',
      error: 'registration update failed',
    })
  })

  it('keeps the app usable when the remote probe fails', async () => {
    const manager = createUpdateManager({
      fetchImpl: vi.fn(async () => { throw new Error('offline') }),
      locationHref: () => 'https://example.test/',
    })

    await manager.checkForUpdate({ manual: true })
    expect(manager.getSnapshot()).toMatchObject({ status: 'error' })
    expect(describeUpdateStatus(manager.getSnapshot())).toBe(
      '检查失败（当前 App 不受影响）',
    )
  })

  it('throttles automatic checks while allowing manual checks through', async () => {
    let now = 0
    const fetchImpl = probeFetch(buildInfo.version, buildInfo.commit)
    const manager = createUpdateManager({
      fetchImpl,
      now: () => now,
      checkIntervalMs: 300000,
      locationHref: () => 'https://example.test/',
    })

    await manager.checkForUpdate()
    await manager.checkForUpdate()
    expect(fetchImpl).toHaveBeenCalledTimes(1)

    now = 300001
    await manager.checkForUpdate()
    expect(fetchImpl).toHaveBeenCalledTimes(2)

    now = 300002
    await manager.checkForUpdate({ manual: true })
    expect(fetchImpl).toHaveBeenCalledTimes(3)
    const probeChecks = fetchImpl.mock.calls.map(([input]) =>
      new URL(String(input)).searchParams.get('check'),
    )
    expect(new Set(probeChecks).size).toBe(3)
  })

  it('publishes ready-next-launch when a waiting worker already exists at registration', () => {
    const registration = new TestRegistration()
    registration.complete(registration.start())
    const manager = createUpdateManager({ locationHref: () => 'https://example.test/' })

    attach(manager, registration)

    expect(manager.getSnapshot().status).toBe('ready-next-launch')
  })
})

function nextPatchVersion(version: string): string {
  const [major, minor, patch] = version.split('.').map(Number)
  return `${major}.${minor}.${patch + 1}`
}

class FakeServiceWorker extends EventTarget {
  state: ServiceWorkerState = 'installing'

  move(next: ServiceWorkerState): void {
    this.state = next
    this.dispatchEvent(new Event('statechange'))
  }
}

class TestRegistration extends EventTarget {
  active: FakeServiceWorker | null = new FakeServiceWorker()
  installing: FakeServiceWorker | null = null
  waiting: FakeServiceWorker | null = null
  update = vi.fn(async () => {})

  constructor() {
    super()
    this.active?.move('activated')
  }

  asRegistration(): ServiceWorkerRegistration {
    return this as unknown as ServiceWorkerRegistration
  }

  start(): FakeServiceWorker {
    this.installing = new FakeServiceWorker()
    this.dispatchEvent(new Event('updatefound'))
    return this.installing
  }

  fail(worker: FakeServiceWorker): void {
    this.installing = null
    worker.move('redundant')
  }

  complete(worker: FakeServiceWorker): void {
    this.installing = null
    this.waiting = worker
    worker.move('installed')
  }
}

function attach(manager: ReturnType<typeof createUpdateManager>, registration: TestRegistration) {
  let callbacks: NonNullable<Parameters<RegisterServiceWorker>[0]> = {}
  manager.register((options) => {
    callbacks = options ?? {}
    callbacks.onRegisteredSW?.('/sw.js', registration.asRegistration())
  })
  return callbacks
}

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((accept, fail) => {
    resolve = accept
    reject = fail
  })
  return { promise, resolve, reject }
}

function probeFetch(version: string, commit: string) {
  return vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    void input
    void init
    return new Response(JSON.stringify({
      version,
      commit,
      builtAt: '2026-08-24T00:00:00.000Z',
    }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })
  })
}
