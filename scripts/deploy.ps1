# Deploy do Hercules na VM Windows (servico WinSW "hercules", porta 3002).
#
# Roda NA VM (PowerShell). Puxa origin via SSH (deploy key em
# C:\Cerberus\.secrets\hercules_deploy_ed25519; ver RUNBOOK_DEPLOY no vault),
# builda com o servico AINDA no ar (build quebrado nao derruba o que esta em
# producao) e so entao reinicia. Sai 0 so no sucesso completo.
#
# Uso (na VM como Administrator, ou via vmrun runProgramInGuest):
#   powershell -ExecutionPolicy Bypass -File C:\Cerberus\repos\hercules\scripts\deploy.ps1
#
# Regra de ouro: sempre puxa origin antes de buildar, pra garantir
# local == origin == VM no mesmo commit.

$ErrorActionPreference = "Continue"   # conferimos $LASTEXITCODE na mao (nao redireciona stderr de git/pnpm)

$root = Split-Path -Parent $PSScriptRoot   # raiz do repo (este script vive em /scripts)
Set-Location $root

function Fail($msg) {
  Write-Host "ERRO: $msg" -ForegroundColor Red
  # O build roda ANTES do restart, entao numa falha o servico segue no ar com o
  # codigo antigo. Garante que esta rodando e sai 1.
  try { if ((Get-Service hercules).Status -ne "Running") { Start-Service hercules } } catch {}
  exit 1
}

Write-Host "== Deploy hercules ==" -ForegroundColor Cyan
Write-Host "HEAD antes : $(git rev-parse --short HEAD)"

# 1. Puxa origin SEMPRE. --ff-only falha alto se a VM tiver commits locais (drift).
$lockAntes = (Get-FileHash pnpm-lock.yaml -ErrorAction SilentlyContinue).Hash
git fetch origin
if ($LASTEXITCODE -ne 0) { Fail "git fetch falhou (deploy key SSH? ver RUNBOOK_DEPLOY)" }
git pull --ff-only origin master
if ($LASTEXITCODE -ne 0) { Fail "git pull --ff-only falhou (VM divergiu de origin?)" }

# 2. Garante VM == origin apos o pull.
$headVm     = (git rev-parse HEAD).Trim()
$headOrigin = (git rev-parse origin/master).Trim()
if ($headVm -ne $headOrigin) { Fail "VM ($headVm) != origin ($headOrigin) apos pull" }
Write-Host "HEAD depois: $(git rev-parse --short HEAD)  (== origin)" -ForegroundColor Green

# 3. Instala deps SO se o lock mudou (frozen: instala exato, nao reescreve).
$lockDepois = (Get-FileHash pnpm-lock.yaml -ErrorAction SilentlyContinue).Hash
if ($lockAntes -ne $lockDepois) {
  Write-Host "pnpm-lock.yaml mudou -> install"
  corepack pnpm install --frozen-lockfile
  if ($LASTEXITCODE -ne 0) { Fail "pnpm install falhou" }
} else {
  Write-Host "pnpm-lock.yaml inalterado -> pula install"
}

# 4. Migrations (idempotente: so aplica as novas).
Write-Host "Migrations..."
corepack pnpm --filter "@hercules/api" migrate:up
if ($LASTEXITCODE -ne 0) { Fail "migrate:up falhou" }

# 5. Build com o servico AINDA no ar (a API nao trava .js/dist; sem modulo nativo
#    carregado). Build quebrado -> Fail sem tocar no servico -> producao intacta.
Write-Host "Build (shared typecheck + api tsup + web vite)..."
corepack pnpm -r build
if ($LASTEXITCODE -ne 0) { Fail "build falhou (producao intacta)" }

# 6. So agora reinicia e confirma saude.
Write-Host "Restart hercules..."
Restart-Service hercules
Start-Sleep 3
if ((Get-Service hercules).Status -ne "Running") { Fail "servico nao ficou Running" }
try {
  $h = Invoke-WebRequest http://localhost:3002/health -UseBasicParsing -TimeoutSec 15
  Write-Host "health: $($h.Content)"
} catch {
  Fail "health check falhou: $($_.Exception.Message)"
}

Write-Host "Deploy OK. VM em $(git rev-parse --short HEAD) (== origin)." -ForegroundColor Green
exit 0
