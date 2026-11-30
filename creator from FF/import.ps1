param([string]$Database = "nextobsession-db")
$ErrorActionPreference = "Stop"
$Parts = @(Get-ChildItem -LiteralPath (Join-Path $PSScriptRoot "sql") -Filter "creators_*.sql" | Sort-Object Name)
foreach ($Part in $Parts) {
    Write-Host "Importing $($Part.Name)..."
    & npx wrangler d1 execute $Database --remote "--file=$($Part.FullName)"
    if ($LASTEXITCODE -ne 0) { throw "Stopped at $($Part.Name). Check the error; completed parts can be rerun without duplicate inserts." }
}
Write-Host "All parts completed. Existing and ignored profiles were skipped."
