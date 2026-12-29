export {
  HUB_APP_ID,
  HUB_DEFAULT_CLOUD_API_URL,
  HUB_DEFAULT_HOST,
  HUB_DEFAULT_HOSTNAME,
  HUB_DEFAULT_INSTANCE_NAME,
  HUB_DEFAULT_PORT,
  HUB_DEFAULT_VENUE_ID,
  HUB_DEFAULT_VENUE_NAME,
  HUB_MDNS_SERVICE,
  HUB_MDNS_SERVICE_TYPE,
  HUB_PROTOCOL_VERSION,
  HUB_SERVICE_NAME,
  HUB_VERSION,
  type HubConfig,
  type HubLogLevel,
  type HubPrinterMode,
  loadHubEnv,
  resolveHubConfig,
} from "./config.js";
export {
  HUB_SCHEMA_VERSION,
  HUB_SQLITE_DDL,
  type HubConflictRecord,
  type HubEventRecord,
  HubStore,
  type PrintAlertRecord,
  PrintIdempotencyConflictError,
  type PrintJobRecord,
  type PrintPrinterRecord,
  printJobStatuses,
} from "./db.js";
export {
  BonjourDiscoveryAdvertiser,
  createDiscoveryDocument,
  type DiscoveryAdvertiser,
  type DiscoveryStatus,
  HubDiscovery,
  type HubDiscoveryDocument,
  type MdnsAdvertisement,
  mdnsTxtRecord,
} from "./discovery.js";
export {
  createInstallPlan,
  defaultInstallerOptions,
  HUB_LAUNCHD_LABEL,
  HUB_SYSTEMD_UNIT,
  type InstallerOptions,
  type InstallerOverrides,
  type InstallerPlatform,
  type InstallFile,
  type InstallPlan,
  renderEnvTemplate,
  renderLaunchdPlist,
  renderSystemdUnit,
  type WriteInstallResult,
  writeInstallPlan,
} from "./installer.js";
export {
  createHubLogger,
  HUB_LOG_REDACT_PATHS,
  type HubLoggerHandle,
} from "./logger.js";
export {
  DisabledPrinterTransport,
  EmulatorPrinterTransport,
  type PrinterHealthSnapshot,
  type PrinterTransport,
  type PrintResult,
  PrintSpooler,
  type PrintSpoolSummary,
  SandboxFilePrinterTransport,
  TcpPrinterTransport,
  type TcpPrinterTransportOptions,
} from "./print-spooler.js";
export {
  type HubPrintingOptions,
  HubPrintingService,
  type KitchenTicketPrintRequest,
  type NonFiscalReceiptPrintRequest,
  type PrintDocumentOutcome,
  type PrinterRouteSummary,
  type PrintFallback,
  printTemplateMessages,
} from "./printing.js";
export {
  EventConflictError,
  HubRealtime,
  type HubRealtimeOptions,
  type PublishEventInput,
  type PublishEventResult,
} from "./realtime.js";
export {
  type CreateHubOptions,
  createHub,
  type Hub,
  type HubHealthReport,
  HubHttpError,
  type HubSyncStatusDto,
  type SyncPushItemResult,
} from "./server.js";
export {
  HubSyncAgent,
  type HubSyncAgentOptions,
  type HubSyncStatus,
  type SyncFlushSummary,
} from "./sync-agent.js";

import { HUB_APP_ID } from "./config.js";

export const APP_ID = HUB_APP_ID;
