<#
  Локальный запуск LKOUT и LKIN на компьютере с Windows (PowerShell 5.1 и новее).

  Исходники могут лежать в синхронизируемой папке (Google Диск, OneDrive).
  Всё, что появляется при установке и работе, — node_modules, сборки, базы,
  файлы, журналы — живёт только на локальном диске (по умолчанию C:\LK_Cache,
  другой путь — переменная LK_LOCAL_ROOT). Причины:
  - node_modules — десятки тысяч файлов, синхронизация тянула бы их каждый раз;
  - живой файл SQLite под синхронизацией портится.

  Рабочая копия C:\LK_Cache\run — зеркало исходников без созданного установкой.
  Перед каждым запуском в неё переносятся только изменённые файлы; зависимости
  ставятся заново, только если изменился package-lock.json; сборка — только
  если изменились файлы приложения.

  lk.ps1 open lkout|lkin    подготовить, запустить и открыть в браузере
  lk.ps1 start [lkout|lkin] подготовить и запустить без браузера (без имени — оба)
  lk.ps1 stop [lkout|lkin]  остановить
  lk.ps1 restart [...]      остановить и запустить
  lk.ps1 status             что запущено, где данные и журналы
  lk.ps1 sync               только перенести изменения исходников
  lk.ps1 install [...]      поставить зависимости (-Force — заново)
  lk.ps1 build [...]        собрать (-Force — даже без изменений)
  lk.ps1 test [...]         проверки: типы и наборы тестов
  lk.ps1 logs lkout|lkin    последние строки журнала сервера
  lk.ps1 shortcuts          ярлыки LKOUT и LKIN на рабочем столе
  lk.ps1 reset-data lkout|lkin  стереть локальные данные (база, файлы)
  lk.ps1 invite             личная ссылка проектировщику (кабинет должен работать)
#>
param(
  [Parameter(Position = 0)]
  [ValidateSet('open', 'start', 'stop', 'restart', 'status', 'sync', 'install', 'build', 'test', 'logs', 'shortcuts', 'reset-data', 'invite')]
  [string]$Command = 'status',
  [Parameter(Position = 1)]
  [ValidateSet('lkout', 'lkin', 'all')]
  [string]$App = 'all',
  [switch]$Force
)

$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false) } catch {}

$SourceRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path.TrimEnd('\')
$LocalRoot = if ($env:LK_LOCAL_ROOT) { $env:LK_LOCAL_ROOT.TrimEnd('\') } else { 'C:\LK_Cache' }
$RunRoot = Join-Path $LocalRoot 'run'
$DataRoot = Join-Path $LocalRoot 'data'
$LogRoot = Join-Path $LocalRoot 'logs'
$StateRoot = Join-Path $LocalRoot 'state'

# Порты — как на сервере: кабинет 3000, LKIN 3100.
$AppInfo = [ordered]@{
  lkout = @{ Dir = 'apps\lkout'; Port = 3000; Name = 'LKOUT (кабинет проектировщика)' }
  lkin  = @{ Dir = 'apps\lkin'; Port = 3100; Name = 'LKIN (рабочее место ВЕЗА)' }
}
$PackageDirs = @('packages\core', 'packages\selection')

# Папки, которые создают установка и сборка. В исходниках их нет (.gitignore),
# и зеркало их не трогает: иначе каждый запуск стирал бы зависимости и сборку.
# Только имена, которых нет среди исходников (например, «screens» и «data»
# сюда нельзя — так называются папки кода).
$GeneratedDirNames = @('node_modules', 'dist', 'prisma-clients', 'catalog-documents', '.cache', 'coverage', '.git', '.tmp.drivedownload', '.tmp.driveupload')

# -Force относится только к своей команде: «build -Force» не переустанавливает зависимости.
$ForceInstall = $Force -and $Command -eq 'install'
$ForceBuild = $Force -and $Command -eq 'build'
# Приложения, пересобранные в этом запуске: работающий сервер с ними перезапускается.
$script:Rebuilt = @()

# Если в системе задан NODE_ENV=production, npm ci пропустит dev-зависимости и сборка упадёт;
# тестовые профили входа тоже выключились бы. Для локального запуска переменная не нужна.
Remove-Item Env:NODE_ENV -ErrorAction SilentlyContinue

$env:npm_config_cache = Join-Path $LocalRoot 'npm-cache'
$env:npm_config_update_notifier = 'false'
$env:npm_config_fund = 'false'
$env:npm_config_audit = 'false'

function Write-Step([string]$Text) { Write-Host ('> ' + $Text) }

function Ensure-Dir([string]$Path) {
  if (-not (Test-Path -LiteralPath $Path)) { New-Item -ItemType Directory -Force -Path $Path | Out-Null }
}

function Get-AppNames([string]$Name) {
  if ($Name -eq 'all') { return @($AppInfo.Keys) }
  return @($Name)
}

function Assert-Node {
  if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    # Node только что поставили, а это окно открыто со старым PATH.
    foreach ($dir in @("$env:ProgramFiles\nodejs", "${env:ProgramFiles(x86)}\nodejs", "$env:LOCALAPPDATA\Programs\nodejs")) {
      if ($dir -and (Test-Path -LiteralPath (Join-Path $dir 'node.exe'))) { $env:Path = $dir + ';' + $env:Path; break }
    }
  }
  if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    throw "Не найден Node.js. Скачайте установщик LTS на https://nodejs.org/ru (версия 22 или новее), установите с настройками по умолчанию и запустите снова. Если только что установили - закройте это окно и запустите заново."
  }
  $ver = ((& node -v) | Out-String).Trim()
  $major = if ($ver -match '^v?(\d+)') { [int]$Matches[1] } else { 0 }
  if ($major -lt 22) { throw "Нужен Node.js 22 или новее, а установлен $ver. Скачайте LTS на https://nodejs.org/ru, установите поверх и запустите снова." }
  if (-not (Get-Command npm -ErrorAction SilentlyContinue)) { throw 'Node.js найден, а npm нет: переустановите Node.js с https://nodejs.org/ru (с настройками по умолчанию).' }
}

# Доступен ли реестр npm: без него первая установка не пройдёт. Проверяется один раз за запуск.
$script:RegistryChecked = $false
function Assert-Registry {
  if ($script:RegistryChecked) { return }
  $script:RegistryChecked = $true
  try { [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12 } catch {}
  $reg = 'https://registry.npmjs.org/'
  try {
    $cfg = ((& cmd.exe /d /c 'npm config get registry 2>nul') | Out-String).Trim()
    if ($cfg -match '^https?://') { $reg = $cfg }
  } catch {}
  try {
    Invoke-WebRequest -Uri $reg -UseBasicParsing -TimeoutSec 20 | Out-Null
  } catch {
    # Любой ответ сервера (даже ошибка) значит, что сеть есть; нет ответа - нет связи.
    if ($_.Exception.Response) { return }
    throw ("Не удаётся связаться с реестром пакетов npm ($reg): $($_.Exception.Message)`n" +
      "Нужен доступ в интернет для первой установки. Если выход в сеть идёт через корпоративный прокси, выполните в командной строке:`n" +
      "  npm config set proxy http://адрес-прокси:порт`n  npm config set https-proxy http://адрес-прокси:порт`n" +
      "и запустите снова. Проверьте также антивирус и брандмауэр.")
  }
}

# Команда через cmd: в PowerShell 5.1 вывод ошибок npm в stderr при
# ErrorActionPreference=Stop обрывал бы скрипт даже при успешном коде.
function Invoke-Logged([string]$Dir, [string]$CommandLine, [string]$LogName) {
  Ensure-Dir $LogRoot
  $log = Join-Path $LogRoot ($LogName + '.log')
  & cmd.exe /d /c "cd /d `"$Dir`" && $CommandLine > `"$log`" 2>&1"
  $code = $LASTEXITCODE
  if ($code -ne 0) {
    Write-Host "Ошибка, код $code. Последние строки журнала ${log}:"
    $tail = @(Get-Content -LiteralPath $log -Tail 40 -Encoding UTF8)
    $tail | ForEach-Object { Write-Host ('  ' + $_) }
    $text = $tail -join "`n"
    $hint = ''
    if ($text -match 'ENOTFOUND|ETIMEDOUT|ECONNRESET|ECONNREFUSED|EAI_AGAIN|CERT_|SELF_SIGNED|UNABLE_TO_VERIFY|proxy') { $hint = ' Похоже на проблему сети или прокси: проверьте интернет, прокси (npm config set proxy ...) и антивирус.' }
    elseif ($text -match 'EPERM|EBUSY|EACCES|EPROTO') { $hint = ' Похоже, файлы блокирует антивирус или другая программа: добавьте C:\LK_Cache в исключения антивируса и запустите снова.' }
    elseif ($text -match 'ENOSPC') { $hint = ' Не хватает места на диске.' }
    throw "Команда «$CommandLine» в папке $Dir завершилась с кодом $code.$hint Полный журнал: $log"
  }
}

function Sync-Sources {
  if ($SourceRoot -ieq $RunRoot) { return }
  foreach ($need in @('apps\lkout\package.json', 'apps\lkin\package.json', 'packages\core\package.json', 'packages\selection\package.json')) {
    if (-not (Test-Path -LiteralPath (Join-Path $SourceRoot $need))) {
      throw "В папке $SourceRoot нет $need. Архив распакован не полностью: распакуйте весь ZIP (правая кнопка - Извлечь всё) и запускайте из распакованной папки."
    }
  }
  if ($SourceRoot.Length -gt 120) { Write-Host "Предупреждение: путь к папке очень длинный ($($SourceRoot.Length) знаков). Если распаковка или копирование падают, перенесите папку ближе к корню диска, например в C:\LK." }
  try {
    Ensure-Dir $RunRoot
    Ensure-Dir $StateRoot
    Ensure-Dir $LogRoot
  } catch {
    throw "Не удалось создать рабочую папку $LocalRoot ($($_.Exception.Message)). Задайте другое место переменной окружения LK_LOCAL_ROOT, например D:\LK_Cache."
  }
  $exclude = $GeneratedDirNames + @(
    (Join-Path $SourceRoot 'apps\lkin\data'),
    (Join-Path $SourceRoot 'apps\lkout\data')
  )
  $rcArgs = @($SourceRoot, $RunRoot, '/MIR', '/FFT', '/R:2', '/W:1', '/NJH', '/NJS', '/NDL', '/NP', '/NS', '/NC', '/XD') + $exclude + @('/XF', 'desktop.ini', '*.log', '~$*')
  $out = & robocopy @rcArgs
  $code = $LASTEXITCODE
  if ($code -ge 8) { throw "Не удалось перенести исходники в $RunRoot (robocopy, код $code)." }
  # package.json клиентов Prisma лежит в git: на него ссылается зависимость file:./prisma-clients/...
  # в apps/lkin/package.json. Остальное в этой папке создаёт сборка (prisma generate), поэтому
  # зеркало её не трогает (prisma-clients в $GeneratedDirNames), а эти файлы переносятся
  # отдельно и только если их ещё нет: рабочая копия остаётся такой же, как папка из git.
  foreach ($client in @('client-sqlite', 'client-pg')) {
    $stubSrc = Join-Path $SourceRoot "apps\lkin\prisma-clients\$client\package.json"
    $stubDst = Join-Path $RunRoot "apps\lkin\prisma-clients\$client\package.json"
    if ((Test-Path -LiteralPath $stubSrc) -and -not (Test-Path -LiteralPath $stubDst)) {
      Ensure-Dir (Split-Path -Parent $stubDst)
      Copy-Item -LiteralPath $stubSrc -Destination $stubDst -Force
    }
  }
  $changed = @($out | ForEach-Object { "$_".Trim() } | Where-Object { $_ })
  if ($changed.Count -eq 0) { return }
  Write-Step "Перенесено изменений: $($changed.Count)"
  # Общие пакеты подключаются к обоим приложениям — их правка требует пересборки обоих.
  $shared = @($changed | Where-Object { $_ -match '\\packages\\' }).Count -gt 0
  foreach ($name in $AppInfo.Keys) {
    $mine = @($changed | Where-Object { $_ -match ('\\apps\\' + $name + '\\') }).Count -gt 0
    if ($mine -or $shared) {
      $marker = Join-Path $StateRoot ($name + '.built')
      if (Test-Path -LiteralPath $marker) { Remove-Item -LiteralPath $marker -Force }
    }
  }
}

function Install-Deps([string]$RelDir) {
  $dir = Join-Path $RunRoot $RelDir
  $lock = Join-Path $dir 'package-lock.json'
  if (-not (Test-Path -LiteralPath $lock)) { throw "Нет $lock — исходники перенесены не полностью." }
  $key = $RelDir -replace '[\\/]', '_'
  $stamp = Join-Path $StateRoot ($key + '.lock')
  $hash = (Get-FileHash -LiteralPath $lock -Algorithm SHA256).Hash
  $installed = (Test-Path -LiteralPath (Join-Path $dir 'node_modules')) -and (Test-Path -LiteralPath $stamp)
  if (-not $ForceInstall -and $installed -and ((Get-Content -LiteralPath $stamp -Raw).Trim() -eq $hash)) { return }
  Assert-Registry
  Write-Step "Зависимости $RelDir (npm ci, первый раз — несколько минут)"
  Invoke-Logged $dir 'npm ci' ('install-' + $key)
  Set-Content -LiteralPath $stamp -Value $hash -Encoding ASCII
  # Новые зависимости — новая сборка.
  foreach ($name in $AppInfo.Keys) {
    if ($RelDir -like 'packages\*' -or $RelDir -eq $AppInfo[$name].Dir) {
      $marker = Join-Path $StateRoot ($name + '.built')
      if (Test-Path -LiteralPath $marker) { Remove-Item -LiteralPath $marker -Force }
    }
  }
}

function Build-App([string]$Name) {
  $dir = Join-Path $RunRoot $AppInfo[$Name].Dir
  $marker = Join-Path $StateRoot ($Name + '.built')
  if (-not $ForceBuild -and (Test-Path -LiteralPath $marker) -and (Test-Path -LiteralPath (Join-Path $dir 'dist'))) { return }
  Write-Step "Сборка $Name"
  Invoke-Logged $dir 'npm run build' ('build-' + $Name)
  Set-Content -LiteralPath $marker -Value (Get-Date -Format s) -Encoding ASCII
  $script:Rebuilt += $Name
}

function Prepare-Apps([string[]]$Names) {
  Assert-Node
  Sync-Sources
  foreach ($p in $PackageDirs) { Install-Deps $p }
  foreach ($n in $Names) { Install-Deps $AppInfo[$n].Dir }
  foreach ($n in $Names) { Build-App $n }
  foreach ($n in $Names) { Ensure-Dir (Join-Path $DataRoot $n) }
}

function Test-PortOpen([int]$Port) {
  $tcp = New-Object System.Net.Sockets.TcpClient
  try {
    $iar = $tcp.BeginConnect('127.0.0.1', $Port, $null, $null)
    if ($iar.AsyncWaitHandle.WaitOne(400, $false)) { $tcp.EndConnect($iar); return $true }
    return $false
  } catch { return $false } finally { $tcp.Close() }
}

# Отвечает ли на порту именно наше приложение, а не чужая программа.
function Test-IsOurs([string]$Name) {
  $port = $AppInfo[$Name].Port
  try {
    if ($Name -eq 'lkin') {
      $r = Invoke-WebRequest -Uri "http://127.0.0.1:$port/api/health" -UseBasicParsing -TimeoutSec 5
      return ($r.Content -match '"dialect"')
    }
    Invoke-WebRequest -Uri "http://127.0.0.1:$port/api/local-check" -UseBasicParsing -TimeoutSec 5 | Out-Null
    return $false
  } catch {
    # Кабинет отвечает на неизвестный адрес /api/* кодом 404 с NOT_FOUND.
    $resp = $_.Exception.Response
    if ($Name -eq 'lkout' -and $resp -and [int]$resp.StatusCode -eq 404) { return $true }
    return $false
  }
}

function Get-ListenerPids([int]$Port) {
  try {
    return @(Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction Stop | Select-Object -ExpandProperty OwningProcess -Unique)
  } catch { return @() }
}

function Start-App([string]$Name) {
  $info = $AppInfo[$Name]
  $port = $info.Port
  if (Test-PortOpen $port) {
    $ours = Test-IsOurs $Name
    if ($ours -and ($script:Rebuilt -notcontains $Name)) { Write-Step "$($info.Name) уже работает: http://localhost:$port/"; return }
    if ($ours) {
      Write-Step "Новая сборка ${Name}: перезапуск"
      Stop-App $Name
      Start-Sleep -Milliseconds 800
    } else {
      $owners = (Get-ListenerPids $port | ForEach-Object { try { (Get-Process -Id $_).ProcessName + " ($_)" } catch { "$_" } }) -join ', '
      throw "Порт $port занят другой программой: $owners. Закройте её и запустите снова."
    }
  }
  $dir = Join-Path $RunRoot $info.Dir
  $data = Join-Path $DataRoot $Name
  Ensure-Dir $data
  Ensure-Dir $LogRoot
  $log = Join-Path $LogRoot ('server-' + $Name + '.log')
  $env:PORT = [string]$port
  $env:SERVICE_KEYS_FILE = Join-Path $DataRoot 'service-keys.json'
  if ($Name -eq 'lkout') {
    $env:LK_DATA_DIR = $data
    $env:LK_HOST = '127.0.0.1'
    $env:LK_PUBLIC_URL = "http://localhost:$port"
    $env:APP_URL = "http://localhost:$port"
    $env:LKIN_URL = "http://127.0.0.1:$($AppInfo.lkin.Port)"
    $env:LKOUT_TEST_PROFILES = '1'
  } else {
    # NODE_ENV=production здесь нарочно не ставится: на своём компьютере включены
    # тестовые профили входа (на сервере их нет). Собранный dist отдаётся и без него.
    $env:LKIN_DATA_DIR = $data
    $env:LKIN_DB = 'sqlite'
    $env:LKIN_TEST_PROFILES = '1'
    # Только этот компьютер: без запроса брандмауэра и без входа из сети.
    $env:FLUX_LISTEN_HOST = '127.0.0.1'
    $env:LKOUT_URL = "http://127.0.0.1:$($AppInfo.lkout.Port)"
  }
  Write-Step "Запуск $($info.Name)"
  $p = Start-Process -FilePath 'cmd.exe' -ArgumentList "/d /c cd /d `"$dir`" && npm start > `"$log`" 2>&1" -WindowStyle Hidden -PassThru
  Remove-Item Env:LKIN_TEST_PROFILES -ErrorAction SilentlyContinue
  Remove-Item Env:LKOUT_TEST_PROFILES -ErrorAction SilentlyContinue
  Set-Content -LiteralPath (Join-Path $StateRoot ($Name + '.pid')) -Value $p.Id -Encoding ASCII
  $sw = [Diagnostics.Stopwatch]::StartNew()
  while ($sw.Elapsed.TotalSeconds -lt 120) {
    if ($p.HasExited) { break }
    if ((Test-PortOpen $port) -and (Test-IsOurs $Name)) {
      Write-Step "$($info.Name): http://localhost:$port/  (данные: $data)"
      if ($Name -eq 'lkin') { Show-OwnerCode $data }
      return
    }
    Start-Sleep -Milliseconds 500
  }
  Write-Host "Сервер не ответил. Последние строки журнала ${log}:"
  if (Test-Path -LiteralPath $log) { Get-Content -LiteralPath $log -Tail 40 -Encoding UTF8 | ForEach-Object { Write-Host ('  ' + $_) } }
  throw "$($info.Name) не запустился."
}

function Show-OwnerCode([string]$Data) {
  $file = Join-Path $Data 'owner-setup-code.txt'
  if (Test-Path -LiteralPath $file) {
    $code = (Get-Content -LiteralPath $file -Raw -Encoding UTF8).Trim()
    Write-Host ''
    Write-Host "  Первый запуск LKIN: создайте владельца в браузере, код запуска: $code"
    Write-Host "  (код лежит в $file)"
    Write-Host ''
  }
}

function Stop-App([string]$Name) {
  $port = $AppInfo[$Name].Port
  $pidFile = Join-Path $StateRoot ($Name + '.pid')
  if (Test-Path -LiteralPath $pidFile) {
    $procId = (Get-Content -LiteralPath $pidFile -Raw).Trim()
    if ($procId) { & taskkill.exe /PID $procId /T /F 2>&1 | Out-Null }
    Remove-Item -LiteralPath $pidFile -Force
  }
  # Сервер мог быть запущен вручную — останавливаем, только если на порту наш сервер.
  if ((Test-PortOpen $port) -and (Test-IsOurs $Name)) {
    foreach ($procId in (Get-ListenerPids $port)) { & taskkill.exe /PID $procId /T /F 2>&1 | Out-Null }
  }
  Write-Step "$($AppInfo[$Name].Name) остановлен"
}

function Show-Status {
  Write-Host "Исходники:     $SourceRoot"
  Write-Host "Рабочая копия: $RunRoot"
  Write-Host "Данные:        $DataRoot"
  Write-Host "Журналы:       $LogRoot"
  foreach ($name in $AppInfo.Keys) {
    $port = $AppInfo[$name].Port
    $state = if ((Test-PortOpen $port) -and (Test-IsOurs $name)) { "работает, http://localhost:$port/" } elseif (Test-PortOpen $port) { "порт $port занят другой программой" } else { 'остановлен' }
    Write-Host ("{0,-6} {1}" -f $name, $state)
  }
}

function Test-Apps([string[]]$Names) {
  Assert-Node
  Sync-Sources
  foreach ($p in $PackageDirs) {
    Install-Deps $p
    Write-Step "Проверки $p"
    Invoke-Logged (Join-Path $RunRoot $p) 'npx tsc --noEmit && npm test' ('test-' + ($p -replace '[\\/]', '_'))
  }
  foreach ($n in $Names) {
    Install-Deps $AppInfo[$n].Dir
    $dir = Join-Path $RunRoot $AppInfo[$n].Dir
    Write-Step "Проверки $n"
    if ($n -eq 'lkout') {
      Invoke-Logged $dir 'npx tsc --noEmit && npm test' 'test-lkout'
    } else {
      # Наборы LKIN большие: здесь — типы; свой набор — npx tsx scripts/test-<область>.ts.
      Invoke-Logged $dir 'npx tsc --noEmit' 'test-lkin'
    }
  }
  Write-Step "Проверки прошли. Журналы — $LogRoot\test-*.log"
}

function New-Shortcuts {
  $desktop = [Environment]::GetFolderPath('Desktop')
  $shell = New-Object -ComObject WScript.Shell
  $items = @(
    @{ File = 'LKOUT.lnk'; Target = (Join-Path $PSScriptRoot 'LKOUT.cmd'); Icon = "$env:SystemRoot\System32\shell32.dll,13"; Text = 'Кабинет проектировщика ВЕЗА' },
    @{ File = 'LKIN.lnk'; Target = (Join-Path $PSScriptRoot 'LKIN.cmd'); Icon = "$env:SystemRoot\System32\shell32.dll,18"; Text = 'Рабочее место сотрудников ВЕЗА' }
  )
  foreach ($it in $items) {
    $lnk = $shell.CreateShortcut((Join-Path $desktop $it.File))
    $lnk.TargetPath = $it.Target
    $lnk.WorkingDirectory = $PSScriptRoot
    $lnk.IconLocation = $it.Icon
    $lnk.Description = $it.Text
    $lnk.Save()
  }
  Write-Step "Ярлыки LKOUT и LKIN — на рабочем столе ($desktop)"
}

function Reset-Data([string]$Name) {
  if ($Name -eq 'all') { throw 'Укажите одно приложение: reset-data lkout или reset-data lkin.' }
  $data = Join-Path $DataRoot $Name
  if (-not $Force) {
    $answer = Read-Host "Стереть все локальные данные $Name в $data? Введите «да»"
    if ($answer -ne 'да') { Write-Step 'Отменено'; return }
  }
  Stop-App $Name
  if (Test-Path -LiteralPath $data) { Remove-Item -LiteralPath $data -Recurse -Force }
  Write-Step "Данные $Name стёрты"
}

# Пока нет LKIN-«Доступа» (R11), ссылку проектировщику выдаёт кабинет по ключу сотрудника.
function New-Invite {
  if (-not ((Test-PortOpen $AppInfo.lkout.Port) -and (Test-IsOurs 'lkout'))) { throw 'Кабинет не запущен — откройте ярлык LKOUT и повторите.' }
  $email = Read-Host 'Почта проектировщика'
  $person = Read-Host 'Имя и фамилия'
  $org = Read-Host 'Организация (бюро)'
  $city = Read-Host 'Город'
  $env:LK_DATA_DIR = Join-Path $DataRoot 'lkout'
  $env:PORT = [string]$AppInfo.lkout.Port
  $dir = Join-Path $RunRoot $AppInfo.lkout.Dir
  $ErrorActionPreference = 'Continue'
  Push-Location -LiteralPath $dir
  try { & node (Join-Path $dir 'node_modules\tsx\dist\cli.mjs') 'server/invite.ts' --email $email --name $person --org $org --city $city }
  finally { Pop-Location }
  Write-Host "Код подтверждения почты придёт в $(Join-Path $env:LK_DATA_DIR 'почта.txt')"
}

try {
  $names = Get-AppNames $App
  switch ($Command) {
    'open' {
      # После R01 кабинет LKOUT берёт файлы и переписку у LKIN, поэтому ярлык LKOUT поднимает оба сервера.
      $toRun = if ($App -eq 'lkout') { @('lkin', 'lkout') } else { $names }
      Prepare-Apps $toRun
      foreach ($n in $toRun) { Start-App $n }
      foreach ($n in $names) { Start-Process ("http://localhost:" + $AppInfo[$n].Port + "/") }
      Write-Host ''
      Write-Host 'Готово. Остановить серверы: СТОП.cmd (или local\STOP.cmd). Журналы: ' $LogRoot
    }
    'start' { Prepare-Apps $names; foreach ($n in $names) { Start-App $n } }
    'stop' { foreach ($n in $names) { Stop-App $n } }
    'restart' { foreach ($n in $names) { Stop-App $n }; Prepare-Apps $names; foreach ($n in $names) { Start-App $n } }
    'status' { Show-Status }
    'sync' { Sync-Sources; Write-Step "Рабочая копия обновлена: $RunRoot" }
    'install' { Assert-Node; Sync-Sources; foreach ($p in $PackageDirs) { Install-Deps $p }; foreach ($n in $names) { Install-Deps $AppInfo[$n].Dir } }
    'build' { Prepare-Apps $names }
    'test' { Test-Apps $names }
    'logs' {
      foreach ($n in $names) {
        $log = Join-Path $LogRoot ('server-' + $n + '.log')
        Write-Host "== $log"
        if (Test-Path -LiteralPath $log) { Get-Content -LiteralPath $log -Tail 60 -Encoding UTF8 }
      }
    }
    'shortcuts' { New-Shortcuts }
    'reset-data' { Reset-Data $App }
    'invite' { New-Invite }
  }
} catch {
  Write-Host ''
  Write-Host ('ОШИБКА: ' + $_.Exception.Message) -ForegroundColor Red
  Write-Host "Журналы установки, сборки и серверов: $LogRoot"
  exit 1
}
