import { useEffect, useRef } from 'react'
import type {
  PersonalBackupDocument,
  PersonalBackupDomain,
  PersonalBackupImportPreview,
} from '../practice/personal-backup'

export interface BackupImportUiState {
  document: PersonalBackupDocument
  fileName: string
  preview: PersonalBackupImportPreview
  selectedDomains: PersonalBackupDomain[]
  overwriteDomains: PersonalBackupDomain[]
}

export interface BackupFeedback {
  kind: 'notice' | 'unchanged' | 'error'
  text: string
}

interface PersonalBackupPanelProps {
  ready: boolean
  busy: boolean
  message?: BackupFeedback
  backup?: BackupImportUiState
  onExport: () => void
  onFile: (file: File | undefined) => void
  onSelectDomain: (domain: PersonalBackupDomain, checked: boolean) => void
  onOverwriteDomain: (domain: PersonalBackupDomain, checked: boolean) => void
  onConfirm: () => void
  onCancel: () => void
}

const domainLabels: Record<PersonalBackupDomain, string> = {
  practice: '学唱进度',
  rates: '播放速度',
  lyricDisplayPreferences: '歌词显示偏好',
  resumeContext: '最近学习位置',
  practiceQueue: '待练队列',
  timingOverrides: 'Timing Debugger 微调',
}

export function PersonalBackupPanel({
  ready, busy, message, backup, onExport, onFile,
  onSelectDomain, onOverwriteDomain, onConfirm, onCancel,
}: PersonalBackupPanelProps) {
  const fileInput = useRef<HTMLInputElement>(null)
  const previewHeading = useRef<HTMLHeadingElement>(null)
  const feedback = useRef<HTMLParagraphElement>(null)
  const confirmationRequested = useRef(false)
  const preview = backup?.preview

  useEffect(() => {
    if (preview) previewHeading.current?.focus()
  }, [preview])

  useEffect(() => {
    if (confirmationRequested.current) {
      confirmationRequested.current = false
      feedback.current?.focus()
    }
  }, [message])

  return (
    <section className="settings-card settings-personal-backup" aria-labelledby="personal-backup-title">
      <h2 id="personal-backup-title">个人状态备份</h2>
      <p>备份学唱进度、播放速度、歌词显示、最近位置、待练队列和微调。恢复前可以先预览。</p>
      <details className="settings-disclosure">
        <summary>文件范围和导入规则</summary>
        <p>历史 Timing 保留记录不包含在此备份中，请单独导出。备份只在浏览器里处理，不含音频、曲库文件、离线下载记录、Cookie 或其他本机数据。</p>
        <p>预览不会改动本机数据。导入失败时会尝试逐项还原并核对。若意外断电，部分数据可能已写入。</p>
      </details>
      <div className="personal-backup-actions">
        <button
          className="control-button control-button--quiet"
          type="button"
          disabled={busy || !ready}
          onClick={onExport}
        >
          {busy ? '处理中…' : '导出个人备份 JSON'}
        </button>
        <label className="personal-backup-file">
          <span>选择本机 JSON 备份</span>
          <input
            ref={fileInput}
            type="file"
            accept="application/json,.json"
            disabled={busy || !ready}
            onChange={(event) => {
              confirmationRequested.current = false
              onFile(event.currentTarget.files?.[0])
              event.currentTarget.value = ''
            }}
          />
        </label>
      </div>
      {!ready ? <p className="settings-muted">曲库加载完成后就能核对备份。</p> : null}
      {message && !backup ? (
        <p className="personal-backup-message" ref={feedback} tabIndex={-1}
          role={message.kind === 'error' ? 'alert' : 'status'}
        >
          {message.text}
        </p>
      ) : null}
      {backup ? (
        <div className="personal-backup-preview" aria-labelledby="backup-preview-title">
          <div className="personal-backup-preview-heading">
            <h3 id="backup-preview-title" ref={previewHeading} tabIndex={-1}>导入预览</h3>
            <strong>{backup.fileName}</strong>
            <p>生成时间 <time dateTime={backup.document.createdAt}>{backup.document.createdAt}</time></p>
          </div>
          <BackupDomains
            backup={backup}
            onSelectDomain={onSelectDomain}
            onOverwriteDomain={onOverwriteDomain}
          />
          <div className="personal-backup-confirm">
            <BackupWriteSummary backup={backup} />
            {message ? (
              <p className="personal-backup-message" ref={feedback} tabIndex={-1}
                role={message.kind === 'error' ? 'alert' : 'status'}
              >
                {message.text}
              </p>
            ) : null}
            <div className="personal-backup-confirm-actions">
              <button
                className="control-button control-button--quiet"
                type="button"
                onClick={() => {
                  confirmationRequested.current = false
                  onCancel()
                  fileInput.current?.focus()
                }}
              >
                取消导入
              </button>
              <button
                className="control-button control-button--primary"
                type="button"
                disabled={busy || backup.selectedDomains.length === 0}
                onClick={() => {
                  confirmationRequested.current = true
                  onConfirm()
                }}
              >
                确认导入所选内容
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  )
}

function BackupDomains({
  backup,
  onSelectDomain,
  onOverwriteDomain,
}: Pick<PersonalBackupPanelProps, 'onSelectDomain' | 'onOverwriteDomain'> & {
  backup: BackupImportUiState
}) {
  const { candidates, skipped } = backup.preview
  const domains = new Set<PersonalBackupDomain>([
    ...candidates.map(({ domain }) => domain),
    ...(Object.keys(skipped) as PersonalBackupDomain[]),
  ])
  if (domains.size === 0) return <p>这份备份里没有可恢复的内容。</p>

  return (
    <fieldset className="personal-backup-domains">
      <legend>选择要恢复的内容</legend>
      <p>默认保留本机数据。遇到冲突时，可以单独为每一类选择覆盖。</p>
      <ul>
        {[...domains].map((domain) => {
          const selected = backup.selectedDomains.includes(domain)
          const entries = candidates.filter((entry) => entry.domain === domain)
          const added = entries.filter(({ state }) => state === 'new').length
          const conflicts = entries.filter(({ state }) => state === 'conflict').length
          const unchanged = entries.filter(({ state }) => state === 'unchanged').length
          return (
            <li key={domain} className="personal-backup-domain" data-selected={selected}>
              <label>
                <input
                  type="checkbox"
                  checked={selected}
                  onChange={(event) => onSelectDomain(domain, event.currentTarget.checked)}
                />
                <span>
                  <strong>{domainLabels[domain]}</strong>
                  <small>新增 {added} · 已有冲突 {conflicts} · 相同 {unchanged} · 跳过 {skipped[domain] ?? 0}</small>
                </span>
              </label>
              {conflicts > 0 ? (
                <label className="personal-backup-overwrite">
                  <input
                    type="checkbox"
                    checked={backup.overwriteDomains.includes(domain)}
                    disabled={!selected}
                    onChange={(event) => onOverwriteDomain(domain, event.currentTarget.checked)}
                  />
                  <span>用备份覆盖这类数据中匹配的本机记录</span>
                </label>
              ) : null}
            </li>
          )
        })}
      </ul>
    </fieldset>
  )
}

function BackupWriteSummary({ backup }: { backup: BackupImportUiState }) {
  const selected = backup.preview.candidates.filter(({ domain }) => backup.selectedDomains.includes(domain))
  const additions = selected.filter(({ state }) => state === 'new').length
  const conflicts = selected.filter(({ state }) => state === 'conflict')
  const overwrites = conflicts.filter(({ domain }) => backup.overwriteDomains.includes(domain)).length

  return (
    <p className="personal-backup-write-summary" aria-live="polite" data-overwrite={overwrites > 0}>
      {backup.selectedDomains.length > 0
        ? `确认后会新增 ${additions} 项、覆盖 ${overwrites} 项，保留所选内容中 ${conflicts.length - overwrites} 项冲突的本机值。`
        : '请先选择要恢复的内容。未选中的内容会保留原样。'}
    </p>
  )
}
