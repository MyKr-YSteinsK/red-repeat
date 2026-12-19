import { useEffect, useState } from 'react'
import sleeve from './unavailable-cover.svg?inline'

// Cover failures are independent of a song's download and identity checks.
// Keep the space occupied, and retry a failed URL once connectivity returns.
export function CatalogCover({ src, className, loading }: {
  src: string
  className?: string
  loading?: 'lazy'
}) {
  const [failedSource, setFailedSource] = useState<string>()
  const unavailable = src === failedSource
  useEffect(() => {
    if (!unavailable) return
    const retry = () => setFailedSource(undefined)
    window.addEventListener('online', retry)
    return () => window.removeEventListener('online', retry)
  }, [unavailable])
  return (
    <img className={className} alt="" src={unavailable ? sleeve : src} loading={loading}
      data-placeholder={unavailable || undefined}
      onError={unavailable ? undefined : () => setFailedSource(src)} />
  )
}
