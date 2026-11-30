export function requireEnv(name: string): string {
  const value = process.env[name]
  if (!value) throw new Error(`Missing environment variable: ${name}`)
  return value
}

export function hasEnv(...names: string[]): boolean {
  return names.every((name) => Boolean(process.env[name]))
}

export function appOrigin(request: Request): string {
  const configured = process.env.APP_URL
  if (configured) return configured.replace(/\/+$/, '')
  const productionUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL
  if (productionUrl) return `https://${productionUrl}`
  return new URL(request.url).origin
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
