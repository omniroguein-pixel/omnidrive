'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'

export default function LoginPage() {
  const router = useRouter()
  const [passcode, setPasscode] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setError('')
    setSubmitting(true)
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode }),
      })
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null
        throw new Error(data?.error ?? 'Could not sign in')
      }
      router.replace('/')
      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="relative flex min-h-screen flex-1 items-center justify-center px-4 py-10">
      <div className="absolute inset-0 overflow-hidden" aria-hidden="true">
        <div className="absolute -left-20 top-0 h-72 w-72 rounded-full bg-[rgba(65,209,199,0.18)] blur-3xl" />
        <div className="absolute right-0 top-16 h-72 w-72 rounded-full bg-[rgba(255,122,102,0.16)] blur-3xl" />
      </div>

      <div className="od-panel relative w-full max-w-md p-7 sm:p-8">
        <div className="mb-8 flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element -- local brand asset, no remote optimization needed */}
          <img
            src="/logo.png"
            alt=""
            aria-hidden="true"
            className="h-14 w-auto max-w-[160px] object-contain"
          />
          <span className="text-2xl font-extrabold tracking-tight text-[var(--od-text)]">OmniDrive</span>
        </div>

        <p className="od-kicker mb-3">Private Drive Hub</p>
        <h1 className="text-3xl font-extrabold tracking-tight text-[var(--od-text)]">Unlock your drives</h1>
        <p className="mt-2 text-sm leading-6 text-[var(--od-muted)]">
          Enter the app passcode to access every connected Google Drive from one place.
        </p>

        <form onSubmit={onSubmit} className="mt-7 space-y-4">
          <label className="block text-sm font-medium text-[var(--od-text)]">
            Passcode
            <input
              type="password"
              required
              autoFocus
              value={passcode}
              onChange={(event) => setPasscode(event.target.value)}
              className="od-input mt-2"
              autoComplete="current-password"
            />
          </label>

          {error && (
            <p className="od-notice od-notice-error" role="alert">
              <span>{error}</span>
            </p>
          )}

          <button type="submit" disabled={submitting} className="od-btn-primary w-full py-3.5">
            {submitting ? 'Checking…' : 'Unlock OmniDrive'}
          </button>
        </form>

        <p className="mt-5 text-xs leading-5 text-[var(--od-dim)]">
          The passcode is set by <code className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[0.7rem] text-[var(--od-muted)]">APP_PASSCODE</code> in your environment.
        </p>
      </div>
    </main>
  )
}
