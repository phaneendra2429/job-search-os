$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $PSScriptRoot
python (Join-Path $RepoRoot "scripts\jobsearch.py") install
