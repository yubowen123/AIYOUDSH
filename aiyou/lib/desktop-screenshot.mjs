import { execFile, spawn } from 'node:child_process';
import { once } from 'node:events';
import { win32 } from 'node:path';
import { promisify } from 'node:util';

const execute = promisify(execFile);
const windowsCapture = `
try {
  Start-Process -FilePath 'ms-screenclip:' -ErrorAction Stop
} catch {
  Start-Process -FilePath (Join-Path $env:SystemRoot 'System32\\SnippingTool.exe') -ErrorAction Stop
}
`;

export function createScreenshotLauncher({
  platform = process.platform,
  systemRoot = process.env.SystemRoot || 'C:\\Windows',
  start = spawn,
  run = execute,
} = {}) {
  let active;
  async function launch() {
    if (platform === 'win32') {
      const powershell = win32.join(systemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
      await run(powershell, ['-NoProfile', '-NonInteractive', '-Command', windowsCapture], {
        windowsHide: true, timeout: 5000,
      });
      return;
    }
    if (platform !== 'darwin') {
      throw Object.assign(new Error('当前平台不支持桌面截图。'), { status: 501 });
    }
    if (active) return;
    // The screenshot stays in the OS clipboard. The app does not read it.
    const child = start('/usr/sbin/screencapture', ['-i', '-U', '-c', '-x', '-d'], { stdio: 'ignore' });
    active = child;
    child.once('close', () => { active = undefined; });
    await once(child, 'spawn');
  }
  return async function startScreenshot() {
    try {
      await launch();
    } catch (error) {
      if (error.status === 501) throw error;
      throw new Error('无法打开系统截图工具。请检查系统截图工具与屏幕录制权限。', { cause: error });
    }
  };
}
