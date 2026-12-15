$ErrorActionPreference = 'Stop'
$modelDirectory = Join-Path $PSScriptRoot 'models'
New-Item -ItemType Directory -Force -Path $modelDirectory | Out-Null

$models = @(
    @{
        Name = 'face_detection_yunet_2023mar.onnx'
        Url = 'https://github.com/opencv/opencv_zoo/raw/refs/heads/main/models/face_detection_yunet/face_detection_yunet_2023mar.onnx'
        Sha256 = '8F2383E4DD3CFBB4553EA8718107FC0423210DC964F9F4280604804ED2552FA4'
    },
    @{
        Name = 'face_recognition_sface_2021dec.onnx'
        Url = 'https://github.com/opencv/opencv_zoo/raw/refs/heads/main/models/face_recognition_sface/face_recognition_sface_2021dec.onnx'
        Sha256 = '0BA9FBFA01B5270C96627C4EF784DA859931E02F04419C829E83484087C34E79'
    }
)

foreach ($model in $models) {
    $destination = Join-Path $modelDirectory $model.Name
    if (-not (Test-Path $destination)) {
        Invoke-WebRequest -Uri $model.Url -OutFile $destination
    }
    if ((Get-Item $destination).Length -lt 100000) {
        throw "Downloaded model '$($model.Name)' looks incomplete. Remove it and retry."
    }
    $actualHash = (Get-FileHash -Path $destination -Algorithm SHA256).Hash.ToUpperInvariant()
    if ($actualHash -ne $model.Sha256) {
        Remove-Item -Path $destination -Force -ErrorAction SilentlyContinue
        throw "Checksum mismatch for '$($model.Name)' (expected $($model.Sha256), got $actualHash). Removed file."
    }
}

Write-Output 'Face matcher models downloaded.'
