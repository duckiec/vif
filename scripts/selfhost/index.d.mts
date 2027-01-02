export type EnvRecord = Record<string, string | undefined>;

export const REPO_ROOT: string;
export const CLI_VERSION: string;
export const COMPATIBLE_RELEASE: string;
export const API_CONTRACT_VERSION: string;
export const COMPOSE_PROJECT: string;
export const DEFAULT_COMPOSE_FILE: string;
export const DEFAULT_ENV_FILE: string;
export const DEFAULT_BACKUP_ROOT: string;
export const DEFAULT_WEB_URL: string;
export const DEFAULT_API_URL: string;
export const DEFAULT_KDS_URL: string;
export const DEFAULT_WEB_PORT: number;
export const DEFAULT_KDS_PORT: number;
export const DEFAULT_HUB_PORT: number;
export const IMAGE_REPOSITORIES: Record<"api" | "web" | "kds" | "hub", string>;
export const DEFAULT_IMAGE_TAG: string;
export const IMAGE_TAG_TEMPLATE: string;
export const REQUIRED_COMPOSE_SERVICES: string[];
export const ALLOWED_PROFILES: string[];
export const BACKUP_HELPER_IMAGE: string;
export const BACKUP_FORMAT_VERSION: number;
export const BACKUP_TOOL_NAME: string;
export const SECRET_MIN_LENGTH: number;
export function absoluteFromRepo(repoRoot: string, value: string): string;

export class EnvFileError extends Error {
  code: string;
  constructor(message: string, code?: string);
}
export function parseEnvFile(content: string): Record<string, string>;
export function formatEnvValue(value: unknown): string;
export function readEnvFile(filePath: string): Record<string, string>;
export function writeEnvFileAtomic(
  filePath: string,
  content: string,
  options?: { overwrite?: boolean; mode?: number; verifyRead?: (content: string) => void },
): string;
export function updateEnvFileContent(content: string, updates: Record<string, string>): string;
export function patchEnvFile(filePath: string, updates: Record<string, string>): string;

export function validateProductionSecret(
  value: string | null | undefined,
  minLength?: number,
): string | null;
export function generateSecret(bytes?: number): string;
export function generatePassword(bytes?: number): string;
export function generateHubToken(): string;
export function validateHubToken(token: string): string | null;

export interface PublicUrlValidation {
  origin?: string;
  url?: URL;
  problem?: string;
}
export function isLocalOrPrivateHostname(rawHostname: string): boolean;
export function isValidHostname(hostname: string): boolean;
export function validatePublicUrl(
  raw: string | undefined,
  options?: { requireHttps?: boolean; rejectPublicHttp?: boolean },
): PublicUrlValidation;
export function parseOrigin(raw: string | undefined): string | null;
export function parseBooleanValue(
  raw: string | undefined,
  fallback: boolean,
  name: string,
): { value?: boolean; problem?: string };
export function parsePortValue(
  raw: string | undefined,
  name: string,
  fallback: number | undefined,
): { value?: number; problem?: string };
export function formatHostPort(host: string, port: number, protocol: string): string;

export interface RunnerOptions {
  input?: string | Buffer;
  encoding?: "utf8" | "buffer";
  env?: Record<string, string>;
  cwd?: string;
  stdio?: "inherit" | "pipe";
}
export interface RunnerResult {
  status: number;
  stdout?: string | Buffer;
  stderr?: string;
  error?: Error;
}
export type DockerRunner = (args: string[], options?: RunnerOptions) => RunnerResult;

export class CommandError extends Error {
  status: number;
  stdout?: string | Buffer;
  stderr?: string;
  constructor(message: string, result?: Partial<RunnerResult>);
}
export type SpawnSyncImpl = (
  command: string,
  args: string[],
  options?: Record<string, unknown>,
) => {
  status?: number | null;
  stdout?: string | Buffer | null;
  stderr?: string | Buffer | null;
  error?: Error;
};
export function createDockerRunner(options?: {
  platform?: string;
  env?: EnvRecord;
  cwd?: string;
  spawnSyncImpl?: SpawnSyncImpl;
  wslDistro?: string;
  dockerBin?: string;
}): DockerRunner;
export function resolveSelfhostPaths(options?: {
  repoRoot?: string;
  cwd?: string;
  envFile?: string;
  composeFile?: string;
}): { repoRoot: string; envFile: string; composeFile: string };
export function normalizeProfileList(raw: unknown): string[];
export function resolveProfiles(env?: EnvRecord, extra?: string[] | string): string[];
export interface ComposeContext {
  composeFile: string;
  envFile?: string;
  project?: string;
  profiles?: string[];
}
export function composeBaseArgs(options: ComposeContext & { https?: boolean }): string[];
export function composeCommand(options: ComposeContext, subcommandArgs: string[]): string[];
export function formatCommand(args: string[]): string;
export function ensureCommandSuccess(result: RunnerResult, label: string): RunnerResult;

export function resolveHealthUrl(options?: { env?: EnvRecord; healthUrl?: string }): string;
export function checkHealthOnce(
  url: string,
  options?: { fetchImpl?: typeof fetch; timeoutMs?: number },
): Promise<{ healthy: boolean; status: number | null; detail: string }>;
export function pollHealth(options?: {
  url?: string;
  timeoutMs?: number;
  intervalMs?: number;
  perAttemptTimeoutMs?: number;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  maxAttempts?: number;
}): Promise<{
  healthy: boolean;
  url?: string;
  attempts: number;
  status: number | null;
  detail: string;
}>;

export interface DoctorIssue {
  severity: "error" | "warning" | "info";
  code: string;
  message: string;
  key?: string;
}
export interface DoctorReport {
  ok: boolean;
  envLoaded: boolean;
  productionMode: boolean;
  profiles: string[];
  errors: DoctorIssue[];
  warnings: DoctorIssue[];
  infos: DoctorIssue[];
  issues: DoctorIssue[];
  targets: {
    smtp?: { host: string; port: number };
    s3?: { url: string };
    hubToken?: boolean;
  };
  checks: Record<string, unknown>;
}
export function validateEnvConfig(
  env?: EnvRecord,
  options?: { extraProfiles?: string[] },
): {
  productionMode: boolean;
  profiles: string[];
  issues: DoctorIssue[];
  errors: DoctorIssue[];
  warnings: DoctorIssue[];
  infos: DoctorIssue[];
  targets: DoctorReport["targets"];
};
export function probeTcp(
  host: string,
  port: number,
  options?: { timeoutMs?: number },
): Promise<{ ok: boolean; error?: string }>;
export function probeHttpReachableUrl(
  rawUrl: string,
  options?: { timeoutMs?: number; fetchImpl?: typeof fetch },
): Promise<{ ok: boolean; status: number | null; error?: string }>;
export function runDoctor(options?: {
  env?: EnvRecord;
  envFile?: string;
  composeFile?: string;
  extraProfiles?: string[];
  offline?: boolean;
  live?: boolean;
  runner?: DockerRunner;
  probes?: {
    tcp?: (
      host: string,
      port: number,
      options?: { timeoutMs?: number },
    ) => Promise<{ ok: boolean; error?: string }>;
    http?: (url: string) => Promise<{ ok: boolean; status?: number | null; error?: string }>;
  };
  fetchImpl?: typeof fetch;
  healthUrl?: string;
  timeoutMs?: number;
}): Promise<DoctorReport>;
export function formatDoctorReport(report: DoctorReport): string[];

export class InitError extends Error {}
export interface InitFlags {
  [key: string]: unknown;
  domain?: string;
  https?: boolean;
  lan?: boolean;
  host?: string;
  webPort?: string | number;
  kdsPort?: string | number;
  hubPort?: string | number;
  webUrl?: string;
  apiUrl?: string;
  kdsUrl?: string;
  siteAddress?: string;
  acmeEmail?: string;
  cookieDomain?: string;
  corsOrigins?: string;
  profile?: string | string[];
  profiles?: string | string[];
  release?: string;
  force?: boolean;
  bootstrap?: boolean;
  noBootstrap?: boolean;
  up?: boolean;
  noUp?: boolean;
  tenant?: string;
  venue?: string;
  owner?: string;
  username?: string;
  email?: string;
  locale?: string;
  timezone?: string;
}
export function buildInitEnvironment(options?: {
  flags?: InitFlags;
  processEnv?: EnvRecord;
  detectLan?: () => string | null;
}): {
  env: Record<string, string>;
  summary: {
    mode: string;
    productionMode: boolean;
    webUrl: string;
    apiUrl: string;
    kdsUrl: string;
    siteAddress: string;
    profiles: string[];
    releaseVersion: string;
    hubPort: number;
    webPort: number;
    kdsPort: number;
  };
  bootstrap: {
    tenantName: string;
    venueName: string;
    ownerName: string;
    username: string;
    email: string;
    locale: string;
    timezone: string;
  };
  host: string;
};
export function renderEnvTemplate(env: Record<string, string>): string;
export function runInit(options?: {
  flags?: InitFlags;
  processEnv?: EnvRecord;
  repoRoot?: string;
  cwd?: string;
  envFile?: string;
  composeFile?: string;
  stdout?: (line: string) => void;
  stderr?: (line: string) => void;
  runner?: DockerRunner;
  detectLan?: () => string | null;
}): Promise<{
  envFile: string;
  wrote: boolean;
  keptExisting: boolean;
  mode: string;
  productionMode: boolean;
  webUrl: string;
  kdsUrl: string;
  profiles: string[];
  releaseVersion: string;
  started: boolean;
  bootstrapped: boolean;
}>;

export class BackupError extends Error {
  code: string;
  constructor(message: string, code?: string);
}
export interface BackupManifest {
  formatVersion: number;
  tool: string;
  version: string;
  cliVersion: string;
  createdAt: string;
  composeProject: string;
  checksumAlgorithm: string;
  files: Record<string, { sha256: string; bytes: number }>;
  database: {
    engine: string;
    file: string;
    bytes: number;
    sha256: string;
    user: string;
    database: string;
    tables: Array<{ name: string; rowCount: number; hash: string }>;
    totalRows: number;
    migrations: { count: number; lastCreatedAt: string | null; lastHash: string | null };
  };
  volumes: Array<{
    name: string;
    logicalName?: string;
    file: string;
    bytes: number;
    sha256: string;
  }>;
  volumesSkipped: string[];
}
export function computeSha256(data: string | Buffer): string;
export function formatBackupTimestamp(date?: Date): string;
export function quoteIdent(identifier: string): string;
export function sanitizeVolumeFileName(volumeName: string): string;
export function safeResolveRelative(rootDir: string, relativePath: string): string;
export function buildPgDumpArgs(options: ComposeContext & { env?: EnvRecord }): string[];
export function buildPsqlQueryArgs(
  options: ComposeContext & { env?: EnvRecord; database?: string; sql: string },
): string[];
export function buildPsqlRestoreArgs(
  options: ComposeContext & { env?: EnvRecord; database?: string },
): string[];
export function buildVolumeBackupArgs(volumeName: string, image?: string): string[];
export function buildVolumeRestoreArgs(volumeName: string, image?: string): string[];
export function buildComposeDownArgs(context: ComposeContext): string[];
export function buildComposeUpDepsArgs(context: ComposeContext): string[];
export function buildComposeUpArgs(context: ComposeContext): string[];
export function buildMigrateArgs(context: ComposeContext): string[];
export const SQL_LIST_TABLES: string;
export const SQL_MIGRATIONS: string;
export function sqlTableStats(tableName: string): string;
export function parseTableStats(text: string): { rowCount: number; hash: string };
export function parseMigrationsRow(text: string): {
  count: number;
  lastCreatedAt: string | null;
  lastHash: string | null;
};
export function fetchDatabaseMetadata(options: {
  runner: DockerRunner;
  context: ComposeContext;
  env: EnvRecord;
  database?: string;
}): {
  tables: Array<{ name: string; rowCount: number; hash: string }>;
  totalRows: number;
  migrations: { count: number; lastCreatedAt: string | null; lastHash: string | null };
};
export function discoverBackupVolumes(options: {
  runner: DockerRunner;
  context: ComposeContext & { project: string };
  explicitVolumes?: string | string[];
  log?: (line: string) => void;
}): { volumes: Array<{ name: string; logicalName: string | null }>; skipped: string[] };
export function validateManifest(manifest: unknown): string[];
export function validateManifestOrThrow<T>(manifest: T): T;
export function readBackupManifest(backupDir: string): {
  manifest: BackupManifest;
  manifestPath: string;
  backupDir: string;
};
export function verifyBackupFiles(
  backupDir: string,
  manifest: BackupManifest,
): Array<{ file: string; bytes: number; sha256: string }>;
export function verifyBackup(backupDir: string): {
  manifest: BackupManifest;
  manifestPath: string;
  backupDir: string;
  files: Array<{ file: string; bytes: number; sha256: string }>;
};
export function findLatestBackup(backupRoot?: string): string | null;
export function compareDatabaseMetadata(
  expected: BackupManifest["database"],
  actual: {
    tables: Array<{ name: string; rowCount: number; hash: string }>;
    totalRows: number;
    migrations: { count: number; lastCreatedAt?: string | null; lastHash?: string | null };
  },
): {
  ok: boolean;
  mismatches: string[];
  tablesChecked: number;
  expectedTotalRows: number;
  actualTotalRows: number;
  extraTables: string[];
};
export function runBackup(options: {
  env?: EnvRecord;
  envFile?: string;
  composeFile?: string;
  project?: string;
  profiles?: string[];
  runner: DockerRunner;
  backupRoot?: string;
  now?: Date | (() => Date);
  volumes?: string | string[];
  repoRoot?: string;
  log?: (line: string) => void;
}): Promise<{ backupDir: string; manifestPath: string; manifest: BackupManifest }>;
export function runRestore(options: {
  env?: EnvRecord;
  envFile?: string;
  composeFile?: string;
  project?: string;
  profiles?: string[];
  runner: DockerRunner;
  backupDir?: string;
  yes?: boolean;
  confirm?:
    | boolean
    | ((context: { backupDir: string; manifest: BackupManifest }) => boolean | Promise<boolean>);
  dryRun?: boolean;
  noStart?: boolean;
  log?: (line: string) => void;
}): Promise<{
  dryRun?: boolean;
  backupDir: string;
  manifest: BackupManifest;
  verified: boolean;
  tablesChecked?: number;
  totalRows?: number;
  volumesRestored?: number;
  started?: boolean;
  migrations?: { expected: unknown; actual: unknown };
}>;

export class UpgradeError extends Error {
  code: string;
  constructor(message: string, code?: string);
}
export function validateImageTag(tag: string): string;
export function formatRollbackInstructions(options: {
  fromVersion: string;
  toVersion: string;
  envFile?: string;
  composeFile?: string;
}): string;
export function buildUpgradePlan(options: {
  env?: EnvRecord;
  composeFile: string;
  envFile: string;
  project?: string;
  to?: string;
  profiles?: string[];
  healthUrl?: string;
  waitTimeoutSeconds?: number;
}): {
  fromVersion: string;
  toVersion: string;
  healthUrl: string;
  profiles: string[];
  steps: Array<{ id: string; description: string; args: string[] }>;
  rollbackInstructions: string;
};
export function runUpgrade(options: {
  env?: EnvRecord;
  envFile?: string;
  composeFile?: string;
  project?: string;
  to?: string;
  profiles?: string[];
  dryRun?: boolean;
  runner?: DockerRunner;
  healthUrl?: string;
  timeoutMs?: number;
  pollIntervalMs?: number;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  log?: (line: string) => void;
}): Promise<{
  dryRun: boolean;
  fromVersion: string;
  toVersion: string;
  healthUrl: string;
  profiles?: string[];
  steps: Array<string | { id: string; description: string; command: string[] }>;
  rollbackInstructions: string;
  health?: {
    healthy: boolean;
    url: string;
    attempts: number;
    status: number | null;
    detail: string;
  };
  envFile?: string;
}>;

export class HubTokenError extends Error {
  code: string;
  constructor(message: string, code?: string);
}
export function runHubToken(options?: {
  envFile?: string;
  rotate?: boolean;
  stdout?: (line: string) => void;
}): Promise<{ envFile: string; token: string; rotated: boolean; printed: boolean }>;

export function getVersionInfo(): {
  cliVersion: string;
  compatibleRelease: string;
  composeProject: string;
  composeFile: string;
  envFile: string;
  imageTagTemplate: string;
  images: Record<"api" | "web" | "kds" | "hub", string>;
  apiContractVersion: string;
};
export function formatVersion(info?: ReturnType<typeof getVersionInfo>): string;

export class CliError extends Error {
  exitCode: number;
  constructor(message: string, exitCode?: number);
}
export function parseArgv(
  argv: string[],
  command: string,
): {
  options: Record<string, unknown>;
  positionals: string[];
  help: boolean;
};
export interface CliDeps {
  io?: { out: (line: string) => void; err: (line: string) => void };
  repoRoot?: string;
  cwd?: string;
  platform?: string;
  processEnv?: EnvRecord;
  runner?: DockerRunner;
  probes?: {
    tcp?: (
      host: string,
      port: number,
      options?: { timeoutMs?: number },
    ) => Promise<{ ok: boolean; error?: string }>;
    http?: (url: string) => Promise<{ ok: boolean; status?: number | null; error?: string }>;
  };
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  now?: (() => number) | Date;
  backupRoot?: string;
  confirm?:
    | boolean
    | ((context: { backupDir: string; manifest: BackupManifest }) => boolean | Promise<boolean>);
  detectLan?: () => string | null;
  doctorTimeoutMs?: number;
  spawnSyncImpl?: SpawnSyncImpl;
}
export function runCli(argv: string[], deps?: CliDeps): Promise<number>;
