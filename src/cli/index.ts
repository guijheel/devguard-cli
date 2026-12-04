#!/usr/bin/env node
import { Command, CommanderError } from 'commander';
import { DevGuardError } from '../utils/errors';
import { getVersion } from '../utils/package-info';
import { runConfigInitCommand, type RawConfigInitOptions } from './commands/config';
import { runRulesCommand, type RawRulesOptions } from './commands/rules';
import { runScanCommand } from './commands/scan';
import type { RawScanOptions } from './options/scan-options';

/** Collects a repeatable option into an array (`--ignore a --ignore b`). */
function collect(value: string, previous: string[]): string[] {
  return [...previous, value];
}

async function main(argv: readonly string[]): Promise<number> {
  const program = new Command();
  program.exitOverride();

  program
    .name('devguard')
    .description(
      'Audit JavaScript and TypeScript projects for unused dependencies, unresolved imports, dead scripts, TypeScript configuration risks and incomplete package metadata.',
    )
    .version(getVersion(), '--version', 'print the installed DevGuard version')
    .showHelpAfterError('Run `devguard --help` for usage.');

  program
    .command('scan')
    .description('scan the current project and report issues')
    .option('--json', 'print machine-readable JSON instead of the terminal report')
    .option(
      '--severity <level>',
      'minimum severity to report: info, warning or error (default: info)',
    )
    .option('--framework <framework>', 'assert the framework: react, next, expo or node')
    .option('--ci', 'fail on warnings as well as errors (for continuous integration)')
    .option('--config <path>', 'use a specific configuration file')
    .option('--ignore <pattern>', 'ignore paths matching a glob (repeatable)', collect, [])
    .option('--ignore-rule <rules>', 'skip rules by id, comma-separated (repeatable)', collect, [])
    .option('--no-color', 'disable colored output')
    .action(async (options: RawScanOptions) => {
      process.exitCode = await runScanCommand(options);
    });

  program
    .command('rules')
    .description('list the analysis rules')
    .option('--json', 'print the rule catalogue as JSON')
    .option('--no-color', 'disable colored output')
    .action((options: RawRulesOptions) => {
      process.exitCode = runRulesCommand(options);
    });

  const configCommand = program
    .command('config')
    .description('manage the DevGuard configuration (init)');

  configCommand
    .command('init')
    .description('create devguard.config.json with defaults')
    .option('--force', 'overwrite an existing configuration file')
    .option('--config <path>', 'write the configuration to a custom path')
    .option('--no-color', 'disable colored output')
    .action(async (options: RawConfigInitOptions) => {
      process.exitCode = await runConfigInitCommand(options);
    });

  try {
    await program.parseAsync([...argv]);
    return typeof process.exitCode === 'number' ? process.exitCode : 0;
  } catch (error) {
    if (error instanceof CommanderError) {
      if (
        error.code === 'commander.helpDisplayed' ||
        error.code === 'commander.help' ||
        error.code === 'commander.version'
      ) {
        return 0;
      }
      return 2;
    }
    throw error;
  }
}

main(process.argv)
  .then((exitCode) => {
    process.exitCode = exitCode;
  })
  .catch((error: unknown) => {
    if (error instanceof DevGuardError) {
      process.stderr.write(`devguard: ${error.message}\n`);
    } else {
      const message = error instanceof Error ? (error.stack ?? error.message) : String(error);
      process.stderr.write(`devguard: unexpected error\n${message}\n`);
    }
    process.exitCode = 2;
  });
