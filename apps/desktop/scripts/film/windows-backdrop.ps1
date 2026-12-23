# Shows the film wallpaper in a window of its own that stays under every other window.
# A GitHub Windows writes "Test Mode" and its build number on the desktop; that text cannot be
# turned off there without a restart, and a film should not show it. Never run it on a computer of your own.
param([Parameter(Mandatory = $true)][string]$Image)
if ($env:GITHUB_ACTIONS -ne "true") { throw "Only for a GitHub runner" }
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type @"
using System; using System.Runtime.InteropServices;
public class Under {
  [DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr h, int i);
  [DllImport("user32.dll")] public static extern int SetWindowLong(IntPtr h, int i, int v);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int t, int flags);
}
"@
$screen = [System.Windows.Forms.Screen]::PrimaryScreen
# The picture is laid out for the whole screen, the way Windows fills the desktop with it
$src = [System.Drawing.Image]::FromFile($Image)
$bmp = New-Object System.Drawing.Bitmap $screen.Bounds.Width, $screen.Bounds.Height
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.InterpolationMode = "HighQualityBicubic"
$scale = [Math]::Max($screen.Bounds.Width / $src.Width, $screen.Bounds.Height / $src.Height)
$w = $src.Width * $scale; $h = $src.Height * $scale
$g.DrawImage($src, [single](($screen.Bounds.Width - $w) / 2), [single](($screen.Bounds.Height - $h) / 2), [single]$w, [single]$h)
$g.Dispose()
$form = New-Object System.Windows.Forms.Form
$form.FormBorderStyle = "None"; $form.StartPosition = "Manual"; $form.ShowInTaskbar = $false
# Only the part above the taskbar: a window over the whole screen would make Windows hide the taskbar
$form.Bounds = $screen.WorkingArea
$form.BackgroundImage = $bmp; $form.BackgroundImageLayout = "None"
$sink = { [Under]::SetWindowPos($form.Handle, [IntPtr]1, 0, 0, 0, 0, 0x13) | Out-Null }
$form.Add_Shown({
  # Not in Alt+Tab, never the active window
  $style = [Under]::GetWindowLong($form.Handle, -20)
  [Under]::SetWindowLong($form.Handle, -20, $style -bor 0x80 -bor 0x08000000) | Out-Null
  & $sink
})
$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 400; $timer.Add_Tick($sink); $timer.Start()
[System.Windows.Forms.Application]::Run($form)
