import { useEffect, useState } from 'react'

export function useObjectUrl(blob?: Blob) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    const next = blob ? URL.createObjectURL(blob) : ''
    // Blob URLs are browser-owned resources; create and dispose after commit.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setUrl(next)
    return () => { if (next) URL.revokeObjectURL(next) }
  }, [blob])
  return url
}
