import { spawn } from 'node:child_process';

function runProcess(cmd, args, timeoutMs = 4000) {
  return new Promise((resolve) => {
    let settled = false;
    /**
     * @param {boolean} ok
     * @param {string | null} [error]
     */
    const done = (ok, error = null) => {
      if (settled) return;
      settled = true;
      resolve({ ok, error });
    };

    let child;
    try {
      child = spawn(cmd, args, {
        stdio: 'ignore',
        windowsHide: true,
      });
    } catch (err) {
      done(false, String(err instanceof Error ? err.message : err));
      return;
    }

    const timer = setTimeout(() => {
      try {
        child.kill();
      } catch {
        // ignore
      }
      done(false, 'timeout');
    }, timeoutMs);

    child.on('error', (err) => {
      clearTimeout(timer);
      done(false, String(err instanceof Error ? err.message : err));
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      done(code === 0, code === 0 ? null : `exit code ${code}`);
    });
  });
}

/**
 * Restore and focus the running Antigravity desktop window.
 * Supports Windows (Win32 P/Invoke via PowerShell), macOS (osascript), and Linux (wmctrl/xdotool).
 * @returns {Promise<{ ok: boolean, platform: string, error?: string | null }>}
 */
export async function focusAntigravityWindow() {
  const platform = process.platform;

  if (platform === 'win32') {
    const psScript = [
      'Add-Type -TypeDefinition @"',
      'using System;',
      'using System.Runtime.InteropServices;',
      'public static class AgyWinFocus {',
      '  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);',
      '  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);',
      '  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);',
      '  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();',
      '  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);',
      '  [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();',
      '  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);',
      '  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr hWnd);',
      '  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);',
      '  [DllImport("user32.dll")] public static extern bool AllowSetForegroundWindow(int dwProcessId);',
      '}',
      '"@',
      '$proc = Get-Process -Name "Antigravity" -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1',
      'if (-not $proc) { exit 2 }',
      '$h = $proc.MainWindowHandle',
      '$fg = [AgyWinFocus]::GetForegroundWindow()',
      'if ($fg -eq $h -and -not [AgyWinFocus]::IsIconic($h)) { exit 0 }',
      'if ([AgyWinFocus]::IsIconic($h)) { [void][AgyWinFocus]::ShowWindow($h, 9) }',
      'elseif (-not [AgyWinFocus]::IsWindowVisible($h)) { [void][AgyWinFocus]::ShowWindow($h, 5) }',
      '$curTid = [AgyWinFocus]::GetCurrentThreadId()',
      '[uint32]$dummy = 0',
      '$fgTid = if ($fg -ne [IntPtr]::Zero) { [AgyWinFocus]::GetWindowThreadProcessId($fg, [ref]$dummy) } else { [uint32]0 }',
      '$targetTid = [AgyWinFocus]::GetWindowThreadProcessId($h, [ref]$dummy)',
      '$attachedFg = $false',
      '$attachedTarget = $false',
      'try {',
      '  if ($fgTid -ne 0 -and $fgTid -ne $curTid) { $attachedFg = [AgyWinFocus]::AttachThreadInput($curTid, $fgTid, $true) }',
      '  if ($targetTid -ne 0 -and $targetTid -ne $curTid -and $targetTid -ne $fgTid) { $attachedTarget = [AgyWinFocus]::AttachThreadInput($curTid, $targetTid, $true) }',
      '  [void][AgyWinFocus]::AllowSetForegroundWindow($proc.Id)',
      '  [void][AgyWinFocus]::BringWindowToTop($h)',
      '  [void][AgyWinFocus]::SetForegroundWindow($h)',
      '} finally {',
      '  if ($attachedTarget) { [void][AgyWinFocus]::AttachThreadInput($curTid, $targetTid, $false) }',
      '  if ($attachedFg) { [void][AgyWinFocus]::AttachThreadInput($curTid, $fgTid, $false) }',
      '}',
      'exit 0',
    ].join('\n');

    const res = await runProcess(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', psScript],
      6000,
    );
    return { ...res, platform };
  }

  if (platform === 'darwin') {
    const res = await runProcess('osascript', ['-e', 'tell application "Antigravity" to activate']);
    return { ...res, platform };
  }

  // Linux fallback chain
  const wmctrl = await runProcess('wmctrl', ['-xa', 'Antigravity']);
  if (wmctrl.ok) return { ...wmctrl, platform };
  const xdotool = await runProcess('xdotool', ['search', '--name', 'Antigravity', 'windowactivate']);
  return { ...xdotool, platform };
}
