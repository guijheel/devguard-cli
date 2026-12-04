import type { ScanResult } from '../../core/types';

/** Machine-readable output: stable key order and no colors. */
export function renderJsonReport(result: ScanResult): string {
  return JSON.stringify(result, null, 2);
}
