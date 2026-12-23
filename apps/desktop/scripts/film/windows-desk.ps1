# Gives a throwaway GitHub Windows a clean dark desktop for filming. Never run it on a computer of your own.
if ($env:GITHUB_ACTIONS -ne "true") { throw "Only for a GitHub runner" }
$ErrorActionPreference = "Continue"
$wall = (Resolve-Path "$PSScriptRoot\wallpaper.jpg").Path
function Set-Reg($path, $name, $value, $type = "DWord") {
  if (-not (Test-Path $path)) { New-Item -Path $path -Force | Out-Null }
  New-ItemProperty -Path $path -Name $name -Value $value -PropertyType $type -Force -ErrorAction SilentlyContinue | Out-Null
}
$cv = "HKCU:\Software\Microsoft\Windows\CurrentVersion"
# Dark look
Set-Reg "$cv\Themes\Personalize" AppsUseLightTheme 0
Set-Reg "$cv\Themes\Personalize" SystemUsesLightTheme 0
Set-Reg "$cv\Themes\Personalize" EnableTransparency 1
# No desktop icons, no version text
Set-Reg "$cv\Explorer\Advanced" HideIcons 1
Set-Reg "HKCU:\Control Panel\Desktop" PaintDesktopVersion 0
# Taskbar: centred, only programs
Set-Reg "$cv\Explorer\Advanced" TaskbarAl 1
Set-Reg "$cv\Explorer\Advanced" ShowTaskViewButton 0
Set-Reg "$cv\Explorer\Advanced" TaskbarDa 0
Set-Reg "$cv\Search" SearchboxTaskbarMode 0
Set-Reg "$cv\PushNotifications" ToastEnabled 0
$layout = "$env:TEMP\taskbar.xml"
$start = "%ALLUSERSPROFILE%\Microsoft\Windows\Start Menu\Programs"
@"
<?xml version="1.0" encoding="utf-8"?>
<LayoutModificationTemplate xmlns="http://schemas.microsoft.com/Start/2014/LayoutModification" xmlns:defaultlayout="http://schemas.microsoft.com/Start/2014/FullDefaultLayout" xmlns:start="http://schemas.microsoft.com/Start/2014/StartLayout" xmlns:taskbar="http://schemas.microsoft.com/Start/2014/TaskbarLayout" Version="1">
  <CustomTaskbarLayoutCollection PinListPlacement="Replace"><defaultlayout:TaskbarLayout><taskbar:TaskbarPinList>
    <taskbar:DesktopApp DesktopApplicationID="Microsoft.Windows.Explorer"/>
    <taskbar:DesktopApp DesktopApplicationLinkPath="$start\Google Chrome.lnk"/>
    <taskbar:DesktopApp DesktopApplicationLinkPath="$start\LibreOffice\LibreOffice Writer.lnk"/>
    <taskbar:DesktopApp DesktopApplicationLinkPath="$start\LibreOffice\LibreOffice Calc.lnk"/>
  </taskbar:TaskbarPinList></defaultlayout:TaskbarLayout></CustomTaskbarLayoutCollection>
</LayoutModificationTemplate>
"@ | Set-Content $layout -Encoding utf8
foreach ($root in "HKLM:\Software\Policies\Microsoft\Windows\Explorer", "HKCU:\Software\Policies\Microsoft\Windows\Explorer") {
  Set-Reg $root StartLayoutFile $layout ExpandString
  Set-Reg $root LockedStartLayout 1
}
Add-Type @"
using System; using System.Runtime.InteropServices;
public class Film {
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int SystemParametersInfo(int a, int b, string c, int d);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindow(string c, string t);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, int m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
}
"@
# The message about the paging file, and the runner's own black window
[Film]::PostMessage([Film]::FindWindow([NullString]::Value, "System Properties"), 0x10, [IntPtr]::Zero, [IntPtr]::Zero) | Out-Null
foreach ($class in "ConsoleWindowClass", "CASCADIA_HOSTING_WINDOW_CLASS") {
  $h = [Film]::FindWindow($class, [NullString]::Value)
  if ($h -ne [IntPtr]::Zero) { [Film]::ShowWindow($h, 0) | Out-Null }
}
Stop-Process -Name explorer -Force
Start-Sleep 5
if (-not (Get-Process explorer -ErrorAction SilentlyContinue)) { Start-Process explorer; Start-Sleep 5 }
Set-ItemProperty "HKCU:\Control Panel\Desktop" WallpaperStyle 10
[Film]::SystemParametersInfo(20, 0, $wall, 3) | Out-Null
Start-Sleep 3
# The wallpaper once more as a window under all others: it covers the "Test Mode" text of a GitHub Windows
Start-Process powershell -WindowStyle Hidden -ArgumentList "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", "`"$PSScriptRoot\windows-backdrop.ps1`"", "-Image", "`"$wall`""
Start-Sleep 4
