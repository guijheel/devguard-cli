import { scan } from '../../index';
import { renderJsonReport } from '../../reporters/json';
import { renderTerminalReport } from '../../reporters/terminal';
import { shouldUseColor } from '../../utils/color';
import { computeExitCode, parseScanOptions, type RawScanOptions } from '../options/scan-options';

export interface CommandStreams {
  stdout: { write(chunk: string): boolean; isTTY?: boolean };
}

export async function runScanCommand(
  raw: RawScanOptions,
  streams: CommandStreams = { stdout: process.stdout },
): Promise<number> {
  const options = parseScanOptions(raw);
  const result = await scan(options.scan);

  const useColor = options.color && !options.json && shouldUseColor(streams.stdout);
  const output = options.json
    ? renderJsonReport(result)
    : renderTerminalReport(result, { color: useColor });

  streams.stdout.write(`${output}\n`);

  return computeExitCode(result.summary, options);
}
