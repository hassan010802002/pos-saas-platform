$ErrorActionPreference = 'Stop'
$repo = 'C:/Users/Hassan.Saeed/Documents/My Projects/pos-saas-platform'
$logs = Join-Path $repo '.devlogs'
New-Item -ItemType Directory -Force -Path $logs | Out-Null

# The local Supabase API port is defined in supabase/config.jsonc. Read it here so
# the dev servers can never drift from the port the local stack is bound to.
$configRaw = Get-Content (Join-Path $repo 'supabase\config.jsonc') -Raw
$configText = [regex]::Replace($configRaw, '/\*[\s\S]*?\*/', '')
$configText = [regex]::Replace($configText, '(?m)^\s*//.*$', '')
$apiPort = [regex]::Match($configText, '"api"\s*:\s*\{[^}]*"port"\s*:\s*(\d+)').Groups[1].Value
if (-not $apiPort) { throw 'Could not resolve the local API port from supabase/config.jsonc' }
$localSupabaseUrl = "http://127.0.0.1:$apiPort"
$localPublishableKey = 'sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH'

$env:APP_ENV = 'local'
$env:PORT = '3000'
$env:CORS_ORIGINS = 'http://localhost:5173'
$env:SUPABASE_URL = $localSupabaseUrl
$env:SUPABASE_PUBLISHABLE_KEY = $localPublishableKey
$env:SUPABASE_JWKS_URL = "$localSupabaseUrl/auth/v1/.well-known/jwks.json"
$env:SUPABASE_JWT_SECRET = ''
$env:REDIS_URL = ''

$api = Start-Process -FilePath 'pnpm.cmd' `
  -ArgumentList '--filter', 'api', 'dev' `
  -WorkingDirectory $repo `
  -RedirectStandardOutput (Join-Path $logs 'api.out.log') `
  -RedirectStandardError (Join-Path $logs 'api.err.log') `
  -WindowStyle Hidden `
  -PassThru
Set-Content -Path (Join-Path $logs 'api.pid') -Value $api.Id

$env:VITE_SUPABASE_URL = $localSupabaseUrl
$env:VITE_SUPABASE_PUBLISHABLE_KEY = $localPublishableKey
$env:VITE_API_BASE_URL = 'http://127.0.0.1:3000/api/v1'

$web = Start-Process -FilePath 'pnpm.cmd' `
  -ArgumentList '--filter', 'web', 'dev' `
  -WorkingDirectory $repo `
  -RedirectStandardOutput (Join-Path $logs 'web.out.log') `
  -RedirectStandardError (Join-Path $logs 'web.err.log') `
  -WindowStyle Hidden `
  -PassThru
Set-Content -Path (Join-Path $logs 'web.pid') -Value $web.Id

Write-Output "supabase local api : $localSupabaseUrl"
Write-Output "api pid=$($api.Id)  web pid=$($web.Id)"
Write-Output "logs in $logs"
