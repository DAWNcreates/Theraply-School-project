# Opens the report in Word, refreshes the table of contents and page numbers, saves it, exports a PDF preview.
#   powershell -File tests/docs/rapport/finalize.ps1 [-Pdf out.pdf]
param([string]$Pdf = "")
$docx = (Resolve-Path "$PSScriptRoot\..\..\..\docs\Theraply_Rapport.docx").Path
$w = New-Object -ComObject Word.Application
$w.Visible = $false; $w.DisplayAlerts = 0
try {
    $d = $w.Documents.Open($docx)
    $d.Fields.Update() | Out-Null
    foreach ($t in $d.TablesOfContents) { $t.Update() }
    $d.Save()
    if ($Pdf) { $d.ExportAsFixedFormat($Pdf, 17) }
    "pages " + $d.ComputeStatistics(2)
    $d.Close()
} finally { $w.Quit() }
