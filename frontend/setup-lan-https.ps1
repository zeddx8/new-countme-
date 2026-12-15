param(
    [string]$LanIp
)

$ErrorActionPreference = 'Stop'

$frontendRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$certificateDirectory = Join-Path $frontendRoot 'certs'
if (-not $LanIp) {
    $LanIp = Read-Host 'Enter this computer''s current LAN IPv4 address (for example 172.20.10.7)'
}
$parsedIp = $null

if (-not [System.Net.IPAddress]::TryParse($LanIp, [ref]$parsedIp) -or $parsedIp.AddressFamily -ne [System.Net.Sockets.AddressFamily]::InterNetwork) {
    throw 'Enter a valid IPv4 address.'
}

$localAddresses = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
    Select-Object -ExpandProperty IPAddress
if ($LanIp -notin $localAddresses) {
    throw "The address $LanIp is not assigned to this computer."
}

New-Item -ItemType Directory -Force -Path $certificateDirectory | Out-Null

$rootSubject = 'CN=CountMe LAN Development CA'
$serverSubject = "CN=$LanIp"
Get-ChildItem 'Cert:\CurrentUser\My' |
    Where-Object { $_.Subject -in @($rootSubject, $serverSubject) } |
    Remove-Item

$rootCertificate = New-SelfSignedCertificate `
    -Type Custom `
    -Subject $rootSubject `
    -CertStoreLocation 'Cert:\CurrentUser\My' `
    -KeyAlgorithm RSA `
    -KeyLength 2048 `
    -KeyExportPolicy Exportable `
    -KeyUsage CertSign,CRLSign,DigitalSignature `
    -TextExtension @('2.5.29.19={critical}{text}CA=TRUE&pathlength=1') `
    -NotAfter (Get-Date).AddYears(5)

$serverCertificate = New-SelfSignedCertificate `
    -Type Custom `
    -Subject $serverSubject `
    -Signer $rootCertificate `
    -CertStoreLocation 'Cert:\CurrentUser\My' `
    -KeyAlgorithm RSA `
    -KeyLength 2048 `
    -KeyExportPolicy Exportable `
    -KeyUsage DigitalSignature,KeyEncipherment `
    -TextExtension @(
        "2.5.29.17={text}DNS=localhost&IPAddress=127.0.0.1&IPAddress=$LanIp",
        '2.5.29.37={text}1.3.6.1.5.5.7.3.1'
    ) `
    -NotAfter (Get-Date).AddYears(2)

$rootCertificatePath = Join-Path $certificateDirectory 'countme-lan-root.cer'
$serverCertificatePath = Join-Path $certificateDirectory 'countme-lan.pfx'
$frontendEnvironmentPath = Join-Path $frontendRoot '.env.local'
$randomBytes = New-Object byte[] 32
$randomGenerator = [System.Security.Cryptography.RandomNumberGenerator]::Create()
$randomGenerator.GetBytes($randomBytes)
$pfxPassphrase = [Convert]::ToBase64String($randomBytes).TrimEnd('=')
$pfxPassword = ConvertTo-SecureString -String $pfxPassphrase -AsPlainText -Force
Export-Certificate -Cert $rootCertificate -FilePath $rootCertificatePath -Force | Out-Null
Export-PfxCertificate -Cert $serverCertificate -FilePath $serverCertificatePath -Password $pfxPassword -Force | Out-Null

$existingEnvironment = if (Test-Path $frontendEnvironmentPath) {
    Get-Content $frontendEnvironmentPath | Where-Object { $_ -notmatch '^COUNTME_HTTPS_PFX_PASSPHRASE=' }
} else {
    @()
}
$environmentLines = @($existingEnvironment) + "COUNTME_HTTPS_PFX_PASSPHRASE=$pfxPassphrase"
[System.IO.File]::WriteAllLines(
    $frontendEnvironmentPath,
    [string[]]$environmentLines,
    [System.Text.UTF8Encoding]::new($false)
)

Write-Host ''
Write-Host 'Local HTTPS certificates created.'
Write-Host "Install the public root certificate on this computer and phone: $rootCertificatePath"
Write-Host "Then use https://${LanIp}:5173 and set FRONTEND_URL to the same URL in backend/.env."
