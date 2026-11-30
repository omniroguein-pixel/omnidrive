import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { requireEnv } from './env'
import type { PublicAccount } from './types'

export type { PublicAccount } from './types'

export type AccountRow = {
  id: string
  email: string
  google_id: string
  display_name: string
  refresh_token_enc: string
  access_token_enc: string | null
  access_token_expires_at: string | null
  scope: string
  quota_limit: number | null
  quota_usage: number | null
  quota_checked_at: string | null
  status: string
  created_at: string
}

let cached: SupabaseClient | null = null

export function db(): SupabaseClient {
  if (!cached) {
    cached = createClient(requireEnv('NEXT_PUBLIC_SUPABASE_URL'), requireEnv('SUPABASE_SERVICE_ROLE_KEY'), {
      auth: { persistSession: false, autoRefreshToken: false },
    })
  }
  return cached
}

const PUBLIC_COLUMNS =
  'id,email,display_name,quota_limit,quota_usage,quota_checked_at,status,created_at'

function toPublic(row: AccountRow): PublicAccount {
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    quotaLimit: row.quota_limit,
    quotaUsage: row.quota_usage,
    quotaCheckedAt: row.quota_checked_at,
    status: row.status,
    createdAt: row.created_at,
  }
}

export async function listAccounts(): Promise<PublicAccount[]> {
  const { data, error } = await db()
    .from('vd_accounts')
    .select(PUBLIC_COLUMNS)
    .order('created_at', { ascending: true })
  if (error) throw new Error(`list accounts: ${error.message}`)
  return (data as AccountRow[]).map(toPublic)
}

export async function getAccount(id: string): Promise<AccountRow | null> {
  const { data, error } = await db().from('vd_accounts').select('*').eq('id', id).maybeSingle()
  if (error) throw new Error(`get account: ${error.message}`)
  return (data as AccountRow | null) ?? null
}

export async function getAccountByEmail(email: string): Promise<AccountRow | null> {
  const { data, error } = await db().from('vd_accounts').select('*').eq('email', email).maybeSingle()
  if (error) throw new Error(`get account by email: ${error.message}`)
  return (data as AccountRow | null) ?? null
}

export type AccountUpsert = {
  email: string
  googleId: string
  displayName: string
  scope: string
  refreshTokenEnc?: string
  accessTokenEnc?: string
  accessTokenExpiresAt?: string
  quotaLimit?: number | null
  quotaUsage?: number | null
}

export async function upsertAccount(input: AccountUpsert): Promise<string> {
  const existing = await getAccountByEmail(input.email)
  const now = new Date().toISOString()

  if (existing) {
    const { error } = await db()
      .from('vd_accounts')
      .update({
        google_id: input.googleId,
        display_name: input.displayName,
        scope: input.scope,
        status: 'active',
        quota_limit: input.quotaLimit ?? existing.quota_limit,
        quota_usage: input.quotaUsage ?? existing.quota_usage,
        quota_checked_at: input.quotaUsage === undefined ? existing.quota_checked_at : now,
        access_token_enc: input.accessTokenEnc ?? existing.access_token_enc,
        access_token_expires_at: input.accessTokenExpiresAt ?? existing.access_token_expires_at,
        ...(input.refreshTokenEnc ? { refresh_token_enc: input.refreshTokenEnc } : {}),
      })
      .eq('id', existing.id)
    if (error) throw new Error(`update account: ${error.message}`)
    return existing.id
  }

  if (!input.refreshTokenEnc) throw new Error('Google did not return a refresh token; remove the app from the account and retry')

  const { data, error } = await db()
    .from('vd_accounts')
    .insert({
      email: input.email,
      google_id: input.googleId,
      display_name: input.displayName,
      scope: input.scope,
      refresh_token_enc: input.refreshTokenEnc,
      access_token_enc: input.accessTokenEnc ?? null,
      access_token_expires_at: input.accessTokenExpiresAt ?? null,
      quota_limit: input.quotaLimit ?? null,
      quota_usage: input.quotaUsage ?? null,
      quota_checked_at: input.quotaUsage === undefined ? null : now,
    })
    .select('id')
    .single()
  if (error) throw new Error(`insert account: ${error.message}`)
  return data.id as string
}

export async function saveAccessToken(
  id: string,
  accessTokenEnc: string,
  expiresAt: string,
  scope?: string,
): Promise<void> {
  const { error } = await db()
    .from('vd_accounts')
    .update({
      access_token_enc: accessTokenEnc,
      access_token_expires_at: expiresAt,
      ...(scope ? { scope } : {}),
    })
    .eq('id', id)
  if (error) throw new Error(`save access token: ${error.message}`)
}

export async function saveQuota(accountId: string, limit: number | null, usage: number | null): Promise<void> {
  const { error } = await db()
    .from('vd_accounts')
    .update({ quota_limit: limit, quota_usage: usage, quota_checked_at: new Date().toISOString() })
    .eq('id', accountId)
  if (error) throw new Error(`save quota: ${error.message}`)
}

export async function setAccountStatus(id: string, status: string): Promise<void> {
  const { error } = await db().from('vd_accounts').update({ status }).eq('id', id)
  if (error) throw new Error(`set account status: ${error.message}`)
}

export async function removeAccount(id: string): Promise<void> {
  const { error } = await db().from('vd_accounts').delete().eq('id', id)
  if (error) throw new Error(`remove account: ${error.message}`)
}
