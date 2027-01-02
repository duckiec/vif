/**
 * AUTO-GENERATED from docs/openapi.json by scripts/generate-api-client.mjs.
 * Do not edit by hand; run `pnpm api:generate` after changing API routes.
 */

export const API_CLIENT_SOURCE = "docs/openapi.json" as const;
export const API_CLIENT_SPEC_VERSION = "3.0.0" as const;

export interface VifApiOperation {
  readonly name: string;
  readonly method: string;
  readonly path: string;
  readonly operationId: string | null;
  readonly summary: string;
  readonly tags: readonly string[];
}

export const VIF_API_OPERATIONS: readonly VifApiOperation[] = [
  {
    name: "getDocs",
    method: "GET",
    path: "/docs",
    operationId: "OpenApiController_getDocs",
    summary: "",
    tags: ["OpenApi"],
  },
  {
    name: "getHealth",
    method: "GET",
    path: "/health",
    operationId: "HealthController_getHealth",
    summary: "",
    tags: ["Health"],
  },
  {
    name: "getHealthz",
    method: "GET",
    path: "/healthz",
    operationId: "ProbeController_getLiveness",
    summary: "",
    tags: ["Probe"],
  },
  {
    name: "postInternalObservabilityTestError",
    method: "POST",
    path: "/internal/observability/test-error",
    operationId: "ObservabilityController_triggerTestError",
    summary: "",
    tags: ["Observability"],
  },
  {
    name: "getOpenapiJson",
    method: "GET",
    path: "/openapi.json",
    operationId: "OpenApiController_getOpenApi",
    summary: "",
    tags: ["OpenApi"],
  },
  {
    name: "getReadyz",
    method: "GET",
    path: "/readyz",
    operationId: "ProbeController_getReadiness",
    summary: "",
    tags: ["Probe"],
  },
  {
    name: "postV1AuthInvitesAccept",
    method: "POST",
    path: "/v1/auth/invites/accept",
    operationId: "AuthController_acceptInvite",
    summary: "",
    tags: ["Auth"],
  },
  {
    name: "getV1AuthInvitesByToken",
    method: "GET",
    path: "/v1/auth/invites/{token}",
    operationId: "AuthController_previewInvite",
    summary: "",
    tags: ["Auth"],
  },
  {
    name: "postV1AuthLogin",
    method: "POST",
    path: "/v1/auth/login",
    operationId: "AuthController_login",
    summary: "",
    tags: ["Auth"],
  },
  {
    name: "postV1AuthLogout",
    method: "POST",
    path: "/v1/auth/logout",
    operationId: "AuthController_logout",
    summary: "",
    tags: ["Auth"],
  },
  {
    name: "postV1AuthMfaEnable",
    method: "POST",
    path: "/v1/auth/mfa/enable",
    operationId: "AuthController_enableMfa",
    summary: "",
    tags: ["Auth"],
  },
  {
    name: "postV1AuthMfaSetup",
    method: "POST",
    path: "/v1/auth/mfa/setup",
    operationId: "AuthController_setupMfa",
    summary: "",
    tags: ["Auth"],
  },
  {
    name: "postV1AuthMfaVerify",
    method: "POST",
    path: "/v1/auth/mfa/verify",
    operationId: "AuthController_verifyMfa",
    summary: "",
    tags: ["Auth"],
  },
  {
    name: "postV1AuthRealtimeToken",
    method: "POST",
    path: "/v1/auth/realtime-token",
    operationId: "AuthController_realtimeToken",
    summary: "",
    tags: ["Auth"],
  },
  {
    name: "getV1Me",
    method: "GET",
    path: "/v1/me",
    operationId: "MeController_getMe",
    summary: "",
    tags: ["Me"],
  },
  {
    name: "getV1Meta",
    method: "GET",
    path: "/v1/meta",
    operationId: "MetaController_getMeta",
    summary: "",
    tags: ["Meta"],
  },
  {
    name: "getV1PublicGuestsExportsByToken",
    method: "GET",
    path: "/v1/public/guests/exports/{token}",
    operationId: "PublicGuestExportsController_getExport",
    summary: "",
    tags: ["PublicGuestExports"],
  },
  {
    name: "getV1PublicStatus",
    method: "GET",
    path: "/v1/public/status",
    operationId: "PublicStatusController_status",
    summary: "",
    tags: ["PublicStatus"],
  },
  {
    name: "getV1PublicVenuesBySlug",
    method: "GET",
    path: "/v1/public/venues/{slug}",
    operationId: "PublicReservationsController_getVenueProfile",
    summary: "",
    tags: ["PublicReservations"],
  },
  {
    name: "getV1PublicVenuesBySlugAvailability",
    method: "GET",
    path: "/v1/public/venues/{slug}/availability",
    operationId: "PublicReservationsController_getAvailability",
    summary: "",
    tags: ["PublicReservations"],
  },
  {
    name: "getV1PublicVenuesBySlugMenu",
    method: "GET",
    path: "/v1/public/venues/{slug}/menu",
    operationId: "PublicMenusController_getPublicMenu",
    summary: "",
    tags: ["PublicMenus"],
  },
  {
    name: "postV1PublicVenuesBySlugReservations",
    method: "POST",
    path: "/v1/public/venues/{slug}/reservations",
    operationId: "PublicReservationsController_createReservation",
    summary: "",
    tags: ["PublicReservations"],
  },
  {
    name: "getV1PublicVenuesBySlugReservationsByCode",
    method: "GET",
    path: "/v1/public/venues/{slug}/reservations/{code}",
    operationId: "PublicReservationsController_getReservation",
    summary: "",
    tags: ["PublicReservations"],
  },
  {
    name: "postV1PublicVenuesBySlugReservationsByCodeCancel",
    method: "POST",
    path: "/v1/public/venues/{slug}/reservations/{code}/cancel",
    operationId: "PublicReservationsController_cancelReservation",
    summary: "",
    tags: ["PublicReservations"],
  },
  {
    name: "getV1ReportsExportsByToken",
    method: "GET",
    path: "/v1/reports/exports/{token}",
    operationId: "PublicReportExportsController_download",
    summary: "",
    tags: ["PublicReportExports"],
  },
  {
    name: "getV1TenantsByTenantIdCompliance",
    method: "GET",
    path: "/v1/tenants/{tenantId}/compliance",
    operationId: "ComplianceController_getStatus",
    summary: "",
    tags: ["Compliance"],
  },
  {
    name: "postV1TenantsByTenantIdComplianceRetentionRun",
    method: "POST",
    path: "/v1/tenants/{tenantId}/compliance/retention/run",
    operationId: "ComplianceController_runRetention",
    summary: "",
    tags: ["Compliance"],
  },
  {
    name: "postV1TenantsByTenantIdInvites",
    method: "POST",
    path: "/v1/tenants/{tenantId}/invites",
    operationId: "TenantsController_createInvite",
    summary: "",
    tags: ["Tenants"],
  },
  {
    name: "patchV1TenantsByTenantIdMembershipsByMembershipId",
    method: "PATCH",
    path: "/v1/tenants/{tenantId}/memberships/{membershipId}",
    operationId: "TenantsController_updateMembershipRole",
    summary: "",
    tags: ["Tenants"],
  },
  {
    name: "getV1TenantsByTenantIdStaff",
    method: "GET",
    path: "/v1/tenants/{tenantId}/staff",
    operationId: "TenantsController_listStaff",
    summary: "",
    tags: ["Tenants"],
  },
  {
    name: "getV1TenantsByTenantIdVenues",
    method: "GET",
    path: "/v1/tenants/{tenantId}/venues",
    operationId: "TenantsController_listVenues",
    summary: "",
    tags: ["Tenants"],
  },
  {
    name: "getV1VenuesByVenueId",
    method: "GET",
    path: "/v1/venues/{venueId}",
    operationId: "VenuesController_getVenue",
    summary: "",
    tags: ["Venues"],
  },
  {
    name: "patchV1VenuesByVenueId",
    method: "PATCH",
    path: "/v1/venues/{venueId}",
    operationId: "VenuesController_updateVenue",
    summary: "",
    tags: ["Venues"],
  },
  {
    name: "getV1VenuesByVenueId86",
    method: "GET",
    path: "/v1/venues/{venueId}/86",
    operationId: "Board86Controller_getBoard",
    summary: "",
    tags: ["Board86"],
  },
  {
    name: "postV1VenuesByVenueId86",
    method: "POST",
    path: "/v1/venues/{venueId}/86",
    operationId: "Board86Controller_markItem",
    summary: "",
    tags: ["Board86"],
  },
  {
    name: "deleteV1VenuesByVenueId86ById",
    method: "DELETE",
    path: "/v1/venues/{venueId}/86/{id}",
    operationId: "Board86Controller_restoreItem",
    summary: "",
    tags: ["Board86"],
  },
  {
    name: "postV1VenuesByVenueId86ByIdRetry",
    method: "POST",
    path: "/v1/venues/{venueId}/86/{id}/retry",
    operationId: "Board86Controller_retryPropagation",
    summary: "",
    tags: ["Board86"],
  },
  {
    name: "postV1VenuesByVenueIdApprovals",
    method: "POST",
    path: "/v1/venues/{venueId}/approvals",
    operationId: "ApprovalsController_createApproval",
    summary: "",
    tags: ["Approvals"],
  },
  {
    name: "getV1VenuesByVenueIdAudit",
    method: "GET",
    path: "/v1/venues/{venueId}/audit",
    operationId: "VenuesController_listAudit",
    summary: "",
    tags: ["Venues"],
  },
  {
    name: "getV1VenuesByVenueIdAvailability",
    method: "GET",
    path: "/v1/venues/{venueId}/availability",
    operationId: "ReservationsController_getAvailability",
    summary: "",
    tags: ["Reservations"],
  },
  {
    name: "getV1VenuesByVenueIdChecksByCheckId",
    method: "GET",
    path: "/v1/venues/{venueId}/checks/{checkId}",
    operationId: "ChecksController_getCheck",
    summary: "",
    tags: ["Checks"],
  },
  {
    name: "postV1VenuesByVenueIdChecksByCheckIdClose",
    method: "POST",
    path: "/v1/venues/{venueId}/checks/{checkId}/close",
    operationId: "ChecksController_closeCheck",
    summary: "",
    tags: ["Checks"],
  },
  {
    name: "postV1VenuesByVenueIdChecksByCheckIdComps",
    method: "POST",
    path: "/v1/venues/{venueId}/checks/{checkId}/comps",
    operationId: "ChecksController_applyComp",
    summary: "",
    tags: ["Checks"],
  },
  {
    name: "postV1VenuesByVenueIdChecksByCheckIdDiscounts",
    method: "POST",
    path: "/v1/venues/{venueId}/checks/{checkId}/discounts",
    operationId: "ChecksController_applyDiscount",
    summary: "",
    tags: ["Checks"],
  },
  {
    name: "postV1VenuesByVenueIdChecksByCheckIdItemsByItemIdVoid",
    method: "POST",
    path: "/v1/venues/{venueId}/checks/{checkId}/items/{itemId}/void",
    operationId: "ChecksController_voidItem",
    summary: "",
    tags: ["Checks"],
  },
  {
    name: "postV1VenuesByVenueIdChecksByCheckIdReopen",
    method: "POST",
    path: "/v1/venues/{venueId}/checks/{checkId}/reopen",
    operationId: "ChecksController_reopenCheck",
    summary: "",
    tags: ["Checks"],
  },
  {
    name: "putV1VenuesByVenueIdChecksByCheckIdSplits",
    method: "PUT",
    path: "/v1/venues/{venueId}/checks/{checkId}/splits",
    operationId: "ChecksController_saveSplits",
    summary: "",
    tags: ["Checks"],
  },
  {
    name: "deleteV1VenuesByVenueIdChecksByCheckIdSplits",
    method: "DELETE",
    path: "/v1/venues/{venueId}/checks/{checkId}/splits",
    operationId: "ChecksController_clearSplits",
    summary: "",
    tags: ["Checks"],
  },
  {
    name: "postV1VenuesByVenueIdChecksByCheckIdSplitsPreview",
    method: "POST",
    path: "/v1/venues/{venueId}/checks/{checkId}/splits/preview",
    operationId: "ChecksController_previewSplits",
    summary: "",
    tags: ["Checks"],
  },
  {
    name: "getV1VenuesByVenueIdClose",
    method: "GET",
    path: "/v1/venues/{venueId}/close",
    operationId: "CloseController_getState",
    summary: "",
    tags: ["Close"],
  },
  {
    name: "postV1VenuesByVenueIdClose",
    method: "POST",
    path: "/v1/venues/{venueId}/close",
    operationId: "CloseController_closeDay",
    summary: "",
    tags: ["Close"],
  },
  {
    name: "postV1VenuesByVenueIdCloseReopen",
    method: "POST",
    path: "/v1/venues/{venueId}/close/reopen",
    operationId: "CloseController_reopenDay",
    summary: "",
    tags: ["Close"],
  },
  {
    name: "postV1VenuesByVenueIdCloseByCloseIdExport",
    method: "POST",
    path: "/v1/venues/{venueId}/close/{closeId}/export",
    operationId: "CloseController_exportClose",
    summary: "",
    tags: ["Close"],
  },
  {
    name: "getV1VenuesByVenueIdFeatureFlags",
    method: "GET",
    path: "/v1/venues/{venueId}/feature-flags",
    operationId: "FeatureFlagsController_list",
    summary: "",
    tags: ["FeatureFlags"],
  },
  {
    name: "getV1VenuesByVenueIdFloors",
    method: "GET",
    path: "/v1/venues/{venueId}/floors",
    operationId: "FloorsController_listFloors",
    summary: "",
    tags: ["Floors"],
  },
  {
    name: "postV1VenuesByVenueIdFloors",
    method: "POST",
    path: "/v1/venues/{venueId}/floors",
    operationId: "FloorsController_createFloor",
    summary: "",
    tags: ["Floors"],
  },
  {
    name: "getV1VenuesByVenueIdFloorsEvents",
    method: "GET",
    path: "/v1/venues/{venueId}/floors/events",
    operationId: "FloorsController_streamEvents",
    summary: "",
    tags: ["Floors"],
  },
  {
    name: "getV1VenuesByVenueIdFloorsByFloorId",
    method: "GET",
    path: "/v1/venues/{venueId}/floors/{floorId}",
    operationId: "FloorsController_getFloor",
    summary: "",
    tags: ["Floors"],
  },
  {
    name: "putV1VenuesByVenueIdFloorsByFloorId",
    method: "PUT",
    path: "/v1/venues/{venueId}/floors/{floorId}",
    operationId: "FloorsController_saveFloor",
    summary: "",
    tags: ["Floors"],
  },
  {
    name: "deleteV1VenuesByVenueIdFloorsByFloorId",
    method: "DELETE",
    path: "/v1/venues/{venueId}/floors/{floorId}",
    operationId: "FloorsController_deleteFloor",
    summary: "",
    tags: ["Floors"],
  },
  {
    name: "postV1VenuesByVenueIdFloorsByFloorIdPublish",
    method: "POST",
    path: "/v1/venues/{venueId}/floors/{floorId}/publish",
    operationId: "FloorsController_publishFloor",
    summary: "",
    tags: ["Floors"],
  },
  {
    name: "getV1VenuesByVenueIdGuests",
    method: "GET",
    path: "/v1/venues/{venueId}/guests",
    operationId: "GuestsController_listGuests",
    summary: "",
    tags: ["Guests"],
  },
  {
    name: "postV1VenuesByVenueIdGuests",
    method: "POST",
    path: "/v1/venues/{venueId}/guests",
    operationId: "GuestsController_createGuest",
    summary: "",
    tags: ["Guests"],
  },
  {
    name: "getV1VenuesByVenueIdGuestsDuplicates",
    method: "GET",
    path: "/v1/venues/{venueId}/guests/duplicates",
    operationId: "GuestsController_findDuplicates",
    summary: "",
    tags: ["Guests"],
  },
  {
    name: "getV1VenuesByVenueIdGuestsById",
    method: "GET",
    path: "/v1/venues/{venueId}/guests/{id}",
    operationId: "GuestsController_getGuest",
    summary: "",
    tags: ["Guests"],
  },
  {
    name: "patchV1VenuesByVenueIdGuestsById",
    method: "PATCH",
    path: "/v1/venues/{venueId}/guests/{id}",
    operationId: "GuestsController_updateGuest",
    summary: "",
    tags: ["Guests"],
  },
  {
    name: "postV1VenuesByVenueIdGuestsByIdAnonymize",
    method: "POST",
    path: "/v1/venues/{venueId}/guests/{id}/anonymize",
    operationId: "GuestsController_anonymizeGuest",
    summary: "",
    tags: ["Guests"],
  },
  {
    name: "postV1VenuesByVenueIdGuestsByIdConsent",
    method: "POST",
    path: "/v1/venues/{venueId}/guests/{id}/consent",
    operationId: "GuestsController_setConsent",
    summary: "",
    tags: ["Guests"],
  },
  {
    name: "postV1VenuesByVenueIdGuestsByIdExport",
    method: "POST",
    path: "/v1/venues/{venueId}/guests/{id}/export",
    operationId: "GuestsController_exportGuest",
    summary: "",
    tags: ["Guests"],
  },
  {
    name: "postV1VenuesByVenueIdGuestsByIdLegalHold",
    method: "POST",
    path: "/v1/venues/{venueId}/guests/{id}/legal-hold",
    operationId: "GuestsController_setLegalHold",
    summary: "",
    tags: ["Guests"],
  },
  {
    name: "postV1VenuesByVenueIdGuestsByIdMerge",
    method: "POST",
    path: "/v1/venues/{venueId}/guests/{id}/merge",
    operationId: "GuestsController_mergeGuest",
    summary: "",
    tags: ["Guests"],
  },
  {
    name: "getV1VenuesByVenueIdHostBoard",
    method: "GET",
    path: "/v1/venues/{venueId}/host-board",
    operationId: "HostBoardController_getHostBoard",
    summary: "",
    tags: ["HostBoard"],
  },
  {
    name: "postV1VenuesByVenueIdHostBoardBlock",
    method: "POST",
    path: "/v1/venues/{venueId}/host-board/block",
    operationId: "HostBoardController_setTableBlocked",
    summary: "",
    tags: ["HostBoard"],
  },
  {
    name: "getV1VenuesByVenueIdHostBoardEvents",
    method: "GET",
    path: "/v1/venues/{venueId}/host-board/events",
    operationId: "HostBoardController_streamEvents",
    summary: "",
    tags: ["HostBoard"],
  },
  {
    name: "postV1VenuesByVenueIdHostBoardMerge",
    method: "POST",
    path: "/v1/venues/{venueId}/host-board/merge",
    operationId: "HostBoardController_mergeTables",
    summary: "",
    tags: ["HostBoard"],
  },
  {
    name: "postV1VenuesByVenueIdHostBoardSeat",
    method: "POST",
    path: "/v1/venues/{venueId}/host-board/seat",
    operationId: "HostBoardController_seatParty",
    summary: "",
    tags: ["HostBoard"],
  },
  {
    name: "postV1VenuesByVenueIdHostBoardTransfer",
    method: "POST",
    path: "/v1/venues/{venueId}/host-board/transfer",
    operationId: "HostBoardController_transferTable",
    summary: "",
    tags: ["HostBoard"],
  },
  {
    name: "postV1VenuesByVenueIdHubHeartbeat",
    method: "POST",
    path: "/v1/venues/{venueId}/hub/heartbeat",
    operationId: "HubHeartbeatController_heartbeat",
    summary: "",
    tags: ["HubHeartbeat"],
  },
  {
    name: "postV1VenuesByVenueIdIntegrationsLightspeedConnect",
    method: "POST",
    path: "/v1/venues/{venueId}/integrations/lightspeed/connect",
    operationId: "LightspeedController_connect",
    summary: "",
    tags: ["Lightspeed"],
  },
  {
    name: "postV1VenuesByVenueIdIntegrationsLightspeedDisconnect",
    method: "POST",
    path: "/v1/venues/{venueId}/integrations/lightspeed/disconnect",
    operationId: "LightspeedController_disconnect",
    summary: "",
    tags: ["Lightspeed"],
  },
  {
    name: "postV1VenuesByVenueIdIntegrationsLightspeedRetry",
    method: "POST",
    path: "/v1/venues/{venueId}/integrations/lightspeed/retry",
    operationId: "LightspeedController_retry",
    summary: "",
    tags: ["Lightspeed"],
  },
  {
    name: "getV1VenuesByVenueIdIntegrationsLightspeedStatus",
    method: "GET",
    path: "/v1/venues/{venueId}/integrations/lightspeed/status",
    operationId: "LightspeedController_getStatus",
    summary: "",
    tags: ["Lightspeed"],
  },
  {
    name: "postV1VenuesByVenueIdIntegrationsLightspeedSync",
    method: "POST",
    path: "/v1/venues/{venueId}/integrations/lightspeed/sync",
    operationId: "LightspeedController_sync",
    summary: "",
    tags: ["Lightspeed"],
  },
  {
    name: "postV1VenuesByVenueIdIntegrationsMonerisConnect",
    method: "POST",
    path: "/v1/venues/{venueId}/integrations/moneris/connect",
    operationId: "MonerisController_connect",
    summary: "",
    tags: ["Moneris"],
  },
  {
    name: "postV1VenuesByVenueIdIntegrationsMonerisDisconnect",
    method: "POST",
    path: "/v1/venues/{venueId}/integrations/moneris/disconnect",
    operationId: "MonerisController_disconnect",
    summary: "",
    tags: ["Moneris"],
  },
  {
    name: "postV1VenuesByVenueIdIntegrationsMonerisRetry",
    method: "POST",
    path: "/v1/venues/{venueId}/integrations/moneris/retry",
    operationId: "MonerisController_retry",
    summary: "",
    tags: ["Moneris"],
  },
  {
    name: "getV1VenuesByVenueIdIntegrationsMonerisStatus",
    method: "GET",
    path: "/v1/venues/{venueId}/integrations/moneris/status",
    operationId: "MonerisController_status",
    summary: "",
    tags: ["Moneris"],
  },
  {
    name: "postV1VenuesByVenueIdIntegrationsMonerisSync",
    method: "POST",
    path: "/v1/venues/{venueId}/integrations/moneris/sync",
    operationId: "MonerisController_sync",
    summary: "",
    tags: ["Moneris"],
  },
  {
    name: "postV1VenuesByVenueIdIntegrationsMonerisTerminals",
    method: "POST",
    path: "/v1/venues/{venueId}/integrations/moneris/terminals",
    operationId: "MonerisController_pairTerminal",
    summary: "",
    tags: ["Moneris"],
  },
  {
    name: "deleteV1VenuesByVenueIdIntegrationsMonerisTerminalsByTerminalId",
    method: "DELETE",
    path: "/v1/venues/{venueId}/integrations/moneris/terminals/{terminalId}",
    operationId: "MonerisController_unpairTerminal",
    summary: "",
    tags: ["Moneris"],
  },
  {
    name: "postV1VenuesByVenueIdIntegrationsMonerisTerminalsByTerminalIdHealth",
    method: "POST",
    path: "/v1/venues/{venueId}/integrations/moneris/terminals/{terminalId}/health",
    operationId: "MonerisController_checkTerminalHealth",
    summary: "",
    tags: ["Moneris"],
  },
  {
    name: "postV1VenuesByVenueIdIntegrationsNotificationsConnect",
    method: "POST",
    path: "/v1/venues/{venueId}/integrations/notifications/connect",
    operationId: "NotificationsController_connect",
    summary: "",
    tags: ["Notifications"],
  },
  {
    name: "postV1VenuesByVenueIdIntegrationsNotificationsDisconnect",
    method: "POST",
    path: "/v1/venues/{venueId}/integrations/notifications/disconnect",
    operationId: "NotificationsController_disconnect",
    summary: "",
    tags: ["Notifications"],
  },
  {
    name: "getV1VenuesByVenueIdIntegrationsNotificationsStatus",
    method: "GET",
    path: "/v1/venues/{venueId}/integrations/notifications/status",
    operationId: "NotificationsController_getStatus",
    summary: "",
    tags: ["Notifications"],
  },
  {
    name: "postV1VenuesByVenueIdIntegrationsQuickbooksConnect",
    method: "POST",
    path: "/v1/venues/{venueId}/integrations/quickbooks/connect",
    operationId: "CloseController_connectQuickBooks",
    summary: "",
    tags: ["Close"],
  },
  {
    name: "postV1VenuesByVenueIdIntegrationsQuickbooksDisconnect",
    method: "POST",
    path: "/v1/venues/{venueId}/integrations/quickbooks/disconnect",
    operationId: "CloseController_disconnectQuickBooks",
    summary: "",
    tags: ["Close"],
  },
  {
    name: "getV1VenuesByVenueIdIntegrationsQuickbooksStatus",
    method: "GET",
    path: "/v1/venues/{venueId}/integrations/quickbooks/status",
    operationId: "CloseController_quickBooksStatus",
    summary: "",
    tags: ["Close"],
  },
  {
    name: "postV1VenuesByVenueIdKdsCoursesReady",
    method: "POST",
    path: "/v1/venues/{venueId}/kds/courses/ready",
    operationId: "KdsController_bumpCourse",
    summary: "",
    tags: ["Kds"],
  },
  {
    name: "getV1VenuesByVenueIdKdsTickets",
    method: "GET",
    path: "/v1/venues/{venueId}/kds/tickets",
    operationId: "KdsController_getTickets",
    summary: "",
    tags: ["Kds"],
  },
  {
    name: "postV1VenuesByVenueIdKdsTicketsByTicketIdBump",
    method: "POST",
    path: "/v1/venues/{venueId}/kds/tickets/{ticketId}/bump",
    operationId: "KdsController_bumpTicket",
    summary: "",
    tags: ["Kds"],
  },
  {
    name: "postV1VenuesByVenueIdKdsTicketsByTicketIdRecall",
    method: "POST",
    path: "/v1/venues/{venueId}/kds/tickets/{ticketId}/recall",
    operationId: "KdsController_recallTicket",
    summary: "",
    tags: ["Kds"],
  },
  {
    name: "getV1VenuesByVenueIdMenus",
    method: "GET",
    path: "/v1/venues/{venueId}/menus",
    operationId: "MenusController_listMenus",
    summary: "",
    tags: ["Menus"],
  },
  {
    name: "postV1VenuesByVenueIdMenus",
    method: "POST",
    path: "/v1/venues/{venueId}/menus",
    operationId: "MenusController_createMenu",
    summary: "",
    tags: ["Menus"],
  },
  {
    name: "getV1VenuesByVenueIdMenusAllergenSheet",
    method: "GET",
    path: "/v1/venues/{venueId}/menus/allergen-sheet",
    operationId: "MenusController_getAllergenSheet",
    summary: "",
    tags: ["Menus"],
  },
  {
    name: "getV1VenuesByVenueIdMenusEvents",
    method: "GET",
    path: "/v1/venues/{venueId}/menus/events",
    operationId: "MenusController_streamEvents",
    summary: "",
    tags: ["Menus"],
  },
  {
    name: "getV1VenuesByVenueIdMenusByMenuId",
    method: "GET",
    path: "/v1/venues/{venueId}/menus/{menuId}",
    operationId: "MenusController_getMenu",
    summary: "",
    tags: ["Menus"],
  },
  {
    name: "putV1VenuesByVenueIdMenusByMenuId",
    method: "PUT",
    path: "/v1/venues/{venueId}/menus/{menuId}",
    operationId: "MenusController_saveMenuDraft",
    summary: "",
    tags: ["Menus"],
  },
  {
    name: "postV1VenuesByVenueIdMenusByMenuIdCategories",
    method: "POST",
    path: "/v1/venues/{venueId}/menus/{menuId}/categories",
    operationId: "MenusController_createCategory",
    summary: "",
    tags: ["Menus"],
  },
  {
    name: "patchV1VenuesByVenueIdMenusByMenuIdCategoriesByCategoryId",
    method: "PATCH",
    path: "/v1/venues/{venueId}/menus/{menuId}/categories/{categoryId}",
    operationId: "MenusController_updateCategory",
    summary: "",
    tags: ["Menus"],
  },
  {
    name: "deleteV1VenuesByVenueIdMenusByMenuIdCategoriesByCategoryId",
    method: "DELETE",
    path: "/v1/venues/{venueId}/menus/{menuId}/categories/{categoryId}",
    operationId: "MenusController_deleteCategory",
    summary: "",
    tags: ["Menus"],
  },
  {
    name: "postV1VenuesByVenueIdMenusByMenuIdDraft",
    method: "POST",
    path: "/v1/venues/{venueId}/menus/{menuId}/draft",
    operationId: "MenusController_createDraft",
    summary: "",
    tags: ["Menus"],
  },
  {
    name: "postV1VenuesByVenueIdMenusByMenuIdItems",
    method: "POST",
    path: "/v1/venues/{venueId}/menus/{menuId}/items",
    operationId: "MenusController_createItem",
    summary: "",
    tags: ["Menus"],
  },
  {
    name: "patchV1VenuesByVenueIdMenusByMenuIdItemsByItemId",
    method: "PATCH",
    path: "/v1/venues/{venueId}/menus/{menuId}/items/{itemId}",
    operationId: "MenusController_updateItem",
    summary: "",
    tags: ["Menus"],
  },
  {
    name: "deleteV1VenuesByVenueIdMenusByMenuIdItemsByItemId",
    method: "DELETE",
    path: "/v1/venues/{venueId}/menus/{menuId}/items/{itemId}",
    operationId: "MenusController_deleteItem",
    summary: "",
    tags: ["Menus"],
  },
  {
    name: "postV1VenuesByVenueIdMenusByMenuIdItemsByItemIdModifierGroups",
    method: "POST",
    path: "/v1/venues/{venueId}/menus/{menuId}/items/{itemId}/modifier-groups",
    operationId: "MenusController_createModifierGroup",
    summary: "",
    tags: ["Menus"],
  },
  {
    name: "patchV1VenuesByVenueIdMenusByMenuIdModifierGroupsByGroupId",
    method: "PATCH",
    path: "/v1/venues/{venueId}/menus/{menuId}/modifier-groups/{groupId}",
    operationId: "MenusController_updateModifierGroup",
    summary: "",
    tags: ["Menus"],
  },
  {
    name: "deleteV1VenuesByVenueIdMenusByMenuIdModifierGroupsByGroupId",
    method: "DELETE",
    path: "/v1/venues/{venueId}/menus/{menuId}/modifier-groups/{groupId}",
    operationId: "MenusController_deleteModifierGroup",
    summary: "",
    tags: ["Menus"],
  },
  {
    name: "postV1VenuesByVenueIdMenusByMenuIdModifierGroupsByGroupIdOptions",
    method: "POST",
    path: "/v1/venues/{venueId}/menus/{menuId}/modifier-groups/{groupId}/options",
    operationId: "MenusController_createModifierOption",
    summary: "",
    tags: ["Menus"],
  },
  {
    name: "patchV1VenuesByVenueIdMenusByMenuIdModifierOptionsByOptionId",
    method: "PATCH",
    path: "/v1/venues/{venueId}/menus/{menuId}/modifier-options/{optionId}",
    operationId: "MenusController_updateModifierOption",
    summary: "",
    tags: ["Menus"],
  },
  {
    name: "deleteV1VenuesByVenueIdMenusByMenuIdModifierOptionsByOptionId",
    method: "DELETE",
    path: "/v1/venues/{venueId}/menus/{menuId}/modifier-options/{optionId}",
    operationId: "MenusController_deleteModifierOption",
    summary: "",
    tags: ["Menus"],
  },
  {
    name: "postV1VenuesByVenueIdMenusByMenuIdPublish",
    method: "POST",
    path: "/v1/venues/{venueId}/menus/{menuId}/publish",
    operationId: "MenusController_publishMenu",
    summary: "",
    tags: ["Menus"],
  },
  {
    name: "postV1VenuesByVenueIdNotificationsMarketing",
    method: "POST",
    path: "/v1/venues/{venueId}/notifications/marketing",
    operationId: "NotificationsController_sendMarketing",
    summary: "",
    tags: ["Notifications"],
  },
  {
    name: "postV1VenuesByVenueIdNotificationsProcess",
    method: "POST",
    path: "/v1/venues/{venueId}/notifications/process",
    operationId: "NotificationsController_process",
    summary: "",
    tags: ["Notifications"],
  },
  {
    name: "postV1VenuesByVenueIdNotificationsRetry",
    method: "POST",
    path: "/v1/venues/{venueId}/notifications/retry",
    operationId: "NotificationsController_retry",
    summary: "",
    tags: ["Notifications"],
  },
  {
    name: "postV1VenuesByVenueIdObservabilityAlertsEvaluate",
    method: "POST",
    path: "/v1/venues/{venueId}/observability/alerts/evaluate",
    operationId: "OperationsController_evaluateAlerts",
    summary: "",
    tags: ["Operations"],
  },
  {
    name: "getV1VenuesByVenueIdObservabilityDiagnostics",
    method: "GET",
    path: "/v1/venues/{venueId}/observability/diagnostics",
    operationId: "OperationsController_diagnostics",
    summary: "",
    tags: ["Operations"],
  },
  {
    name: "getV1VenuesByVenueIdObservabilityLogBundle",
    method: "GET",
    path: "/v1/venues/{venueId}/observability/log-bundle",
    operationId: "OperationsController_logBundle",
    summary: "",
    tags: ["Operations"],
  },
  {
    name: "getV1VenuesByVenueIdObservabilityOverview",
    method: "GET",
    path: "/v1/venues/{venueId}/observability/overview",
    operationId: "OperationsController_overview",
    summary: "",
    tags: ["Operations"],
  },
  {
    name: "getV1VenuesByVenueIdOrdering",
    method: "GET",
    path: "/v1/venues/{venueId}/ordering",
    operationId: "OrderingController_getOrdering",
    summary: "",
    tags: ["Ordering"],
  },
  {
    name: "postV1VenuesByVenueIdOrderingSend",
    method: "POST",
    path: "/v1/venues/{venueId}/ordering/send",
    operationId: "OrderingController_sendOrder",
    summary: "",
    tags: ["Ordering"],
  },
  {
    name: "postV1VenuesByVenueIdOrderingSendsBySendIdUndo",
    method: "POST",
    path: "/v1/venues/{venueId}/ordering/sends/{sendId}/undo",
    operationId: "OrderingController_undoOrderSend",
    summary: "",
    tags: ["Ordering"],
  },
  {
    name: "getV1VenuesByVenueIdPayments",
    method: "GET",
    path: "/v1/venues/{venueId}/payments",
    operationId: "PaymentsController_list",
    summary: "",
    tags: ["Payments"],
  },
  {
    name: "getV1VenuesByVenueIdPaymentsContext",
    method: "GET",
    path: "/v1/venues/{venueId}/payments/context",
    operationId: "PaymentsController_context",
    summary: "",
    tags: ["Payments"],
  },
  {
    name: "postV1VenuesByVenueIdPaymentsIntent",
    method: "POST",
    path: "/v1/venues/{venueId}/payments/intent",
    operationId: "PaymentsController_createIntent",
    summary: "",
    tags: ["Payments"],
  },
  {
    name: "postV1VenuesByVenueIdPaymentsIntentByIdReceipt",
    method: "POST",
    path: "/v1/venues/{venueId}/payments/intent/{id}/receipt",
    operationId: "PaymentsController_receipt",
    summary: "",
    tags: ["Payments"],
  },
  {
    name: "postV1VenuesByVenueIdPaymentsByIdRefund",
    method: "POST",
    path: "/v1/venues/{venueId}/payments/{id}/refund",
    operationId: "PaymentsController_refund",
    summary: "",
    tags: ["Payments"],
  },
  {
    name: "getV1VenuesByVenueIdRealtimeEvents",
    method: "GET",
    path: "/v1/venues/{venueId}/realtime/events",
    operationId: "RealtimeController_listEvents",
    summary: "",
    tags: ["Realtime"],
  },
  {
    name: "getV1VenuesByVenueIdRealtimePresence",
    method: "GET",
    path: "/v1/venues/{venueId}/realtime/presence",
    operationId: "RealtimeController_getPresence",
    summary: "",
    tags: ["Realtime"],
  },
  {
    name: "getV1VenuesByVenueIdReportsSummary",
    method: "GET",
    path: "/v1/venues/{venueId}/reports/summary",
    operationId: "ReportsController_getSummary",
    summary: "",
    tags: ["Reports"],
  },
  {
    name: "getV1VenuesByVenueIdReportsByReport",
    method: "GET",
    path: "/v1/venues/{venueId}/reports/{report}",
    operationId: "ReportsController_getReport",
    summary: "",
    tags: ["Reports"],
  },
  {
    name: "postV1VenuesByVenueIdReportsByReportExport",
    method: "POST",
    path: "/v1/venues/{venueId}/reports/{report}/export",
    operationId: "ReportsController_createExport",
    summary: "",
    tags: ["Reports"],
  },
  {
    name: "getV1VenuesByVenueIdReservations",
    method: "GET",
    path: "/v1/venues/{venueId}/reservations",
    operationId: "ReservationsController_getReservationBook",
    summary: "",
    tags: ["Reservations"],
  },
  {
    name: "postV1VenuesByVenueIdReservations",
    method: "POST",
    path: "/v1/venues/{venueId}/reservations",
    operationId: "ReservationsController_createReservation",
    summary: "",
    tags: ["Reservations"],
  },
  {
    name: "getV1VenuesByVenueIdReservationsMetrics",
    method: "GET",
    path: "/v1/venues/{venueId}/reservations/metrics",
    operationId: "ReservationsController_getMetrics",
    summary: "",
    tags: ["Reservations"],
  },
  {
    name: "postV1VenuesByVenueIdReservationsRemindersRun",
    method: "POST",
    path: "/v1/venues/{venueId}/reservations/reminders/run",
    operationId: "ReservationsController_runReminders",
    summary: "",
    tags: ["Reservations"],
  },
  {
    name: "patchV1VenuesByVenueIdReservationsById",
    method: "PATCH",
    path: "/v1/venues/{venueId}/reservations/{id}",
    operationId: "ReservationsController_updateReservation",
    summary: "",
    tags: ["Reservations"],
  },
  {
    name: "postV1VenuesByVenueIdReservationsByIdNoShow",
    method: "POST",
    path: "/v1/venues/{venueId}/reservations/{id}/no-show",
    operationId: "ReservationsController_noShowReservation",
    summary: "",
    tags: ["Reservations"],
  },
  {
    name: "postV1VenuesByVenueIdReservationsByIdSeat",
    method: "POST",
    path: "/v1/venues/{venueId}/reservations/{id}/seat",
    operationId: "ReservationsController_seatReservation",
    summary: "",
    tags: ["Reservations"],
  },
  {
    name: "getV1VenuesByVenueIdSyncConflicts",
    method: "GET",
    path: "/v1/venues/{venueId}/sync/conflicts",
    operationId: "SyncController_listConflicts",
    summary: "",
    tags: ["Sync"],
  },
  {
    name: "postV1VenuesByVenueIdSyncConflictsByIdResolve",
    method: "POST",
    path: "/v1/venues/{venueId}/sync/conflicts/{id}/resolve",
    operationId: "SyncController_resolveConflict",
    summary: "",
    tags: ["Sync"],
  },
  {
    name: "getV1VenuesByVenueIdSyncOutbox",
    method: "GET",
    path: "/v1/venues/{venueId}/sync/outbox",
    operationId: "SyncController_listOutbox",
    summary: "",
    tags: ["Sync"],
  },
  {
    name: "postV1VenuesByVenueIdSyncProcess",
    method: "POST",
    path: "/v1/venues/{venueId}/sync/process",
    operationId: "SyncController_process",
    summary: "",
    tags: ["Sync"],
  },
  {
    name: "postV1VenuesByVenueIdSyncPush",
    method: "POST",
    path: "/v1/venues/{venueId}/sync/push",
    operationId: "SyncController_push",
    summary: "",
    tags: ["Sync"],
  },
  {
    name: "postV1VenuesByVenueIdSyncRetry",
    method: "POST",
    path: "/v1/venues/{venueId}/sync/retry",
    operationId: "SyncController_retry",
    summary: "",
    tags: ["Sync"],
  },
  {
    name: "getV1VenuesByVenueIdSyncStatus",
    method: "GET",
    path: "/v1/venues/{venueId}/sync/status",
    operationId: "SyncController_getStatus",
    summary: "",
    tags: ["Sync"],
  },
  {
    name: "getV1VenuesByVenueIdTraining",
    method: "GET",
    path: "/v1/venues/{venueId}/training",
    operationId: "TrainingController_getStatus",
    summary: "",
    tags: ["Training"],
  },
  {
    name: "postV1VenuesByVenueIdTrainingReset",
    method: "POST",
    path: "/v1/venues/{venueId}/training/reset",
    operationId: "TrainingController_reset",
    summary: "",
    tags: ["Training"],
  },
  {
    name: "getV1VenuesByVenueIdWaitlist",
    method: "GET",
    path: "/v1/venues/{venueId}/waitlist",
    operationId: "ReservationsController_listWaitlist",
    summary: "",
    tags: ["Reservations"],
  },
  {
    name: "postV1VenuesByVenueIdWaitlist",
    method: "POST",
    path: "/v1/venues/{venueId}/waitlist",
    operationId: "ReservationsController_createWaitlistEntry",
    summary: "",
    tags: ["Reservations"],
  },
  {
    name: "postV1VenuesByVenueIdWaitlistByIdCall",
    method: "POST",
    path: "/v1/venues/{venueId}/waitlist/{id}/call",
    operationId: "ReservationsController_callWaitlistEntry",
    summary: "",
    tags: ["Reservations"],
  },
  {
    name: "postV1VenuesByVenueIdWaitlistByIdSeat",
    method: "POST",
    path: "/v1/venues/{venueId}/waitlist/{id}/seat",
    operationId: "ReservationsController_seatWaitlistEntry",
    summary: "",
    tags: ["Reservations"],
  },
  {
    name: "postV1WebhooksLightspeed",
    method: "POST",
    path: "/v1/webhooks/lightspeed",
    operationId: "LightspeedWebhookController_handleLightspeedWebhook",
    summary: "",
    tags: ["LightspeedWebhook"],
  },
  {
    name: "postV1WebhooksMoneris",
    method: "POST",
    path: "/v1/webhooks/moneris",
    operationId: "MonerisWebhookController_handleMonerisWebhook",
    summary: "",
    tags: ["MonerisWebhook"],
  },
  {
    name: "postV1WebhooksPostmark",
    method: "POST",
    path: "/v1/webhooks/postmark",
    operationId: "NotificationsWebhookController_handlePostmark",
    summary: "",
    tags: ["NotificationsWebhook"],
  },
  {
    name: "postV1WebhooksTwilio",
    method: "POST",
    path: "/v1/webhooks/twilio",
    operationId: "NotificationsWebhookController_handleTwilio",
    summary: "",
    tags: ["NotificationsWebhook"],
  },
] as const;

export type VifApiQueryValue =
  string | number | boolean | null | undefined | ReadonlyArray<string | number | boolean>;

export interface VifApiRequestOptions {
  pathParams?: Record<string, string | number>;
  query?: Record<string, VifApiQueryValue>;
  body?: unknown;
  token?: string | null;
  headers?: Record<string, string>;
  signal?: AbortSignal;
}

export interface VifApiClientOptions {
  baseUrl?: string;
  fetch?: typeof fetch;
  token?: string | null;
  headers?: Record<string, string>;
}

export interface VifApiResponse<T = unknown> {
  ok: boolean;
  status: number;
  headers: Headers;
  data: T | null;
  text: string;
  response: Response;
}

export class VifApiError extends Error {
  readonly status: number;
  readonly code: string | null;
  readonly body: unknown;

  constructor(options: { status: number; code: string | null; body: unknown; message: string }) {
    super(options.message);
    this.name = "VifApiError";
    this.status = options.status;
    this.code = options.code;
    this.body = options.body;
  }
}

export function buildVifApiUrl(
  baseUrl: string,
  path: string,
  options: Pick<VifApiRequestOptions, "pathParams" | "query"> = {},
): string {
  const base = baseUrl.replace(/\/+$/, "");
  const resolvedPath = path.replace(/\{([^}]+)\}/g, (_match, name: string) => {
    const value = options.pathParams?.[name];
    if (value === undefined || value === null || String(value).length === 0) {
      throw new Error(`Missing path parameter: ${name}`);
    }
    return encodeURIComponent(String(value));
  });
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(options.query ?? {})) {
    if (value === undefined || value === null) {
      continue;
    }
    if (Array.isArray(value)) {
      for (const entry of value) {
        params.append(key, String(entry));
      }
    } else {
      params.set(key, String(value));
    }
  }
  const queryString = params.toString();
  return `${base}${resolvedPath}${queryString.length > 0 ? `?${queryString}` : ""}`;
}

export class VifApiClient {
  readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;
  private readonly token: string | null;
  private readonly headers: Record<string, string>;

  constructor(options: VifApiClientOptions = {}) {
    this.baseUrl = (options.baseUrl ?? "http://127.0.0.1:3001").replace(/\/+$/, "");
    this.fetchImpl = options.fetch ?? globalThis.fetch.bind(globalThis);
    this.token = options.token ?? null;
    this.headers = options.headers ?? {};
  }

  async request<T = unknown>(
    method: string,
    path: string,
    options: VifApiRequestOptions = {},
  ): Promise<VifApiResponse<T>> {
    const url = buildVifApiUrl(this.baseUrl, path, options);
    const headers: Record<string, string> = {
      accept: "application/json",
      ...this.headers,
      ...(options.headers ?? {}),
    };
    const token = options.token ?? this.token;
    if (token) {
      headers.authorization = `Bearer ${token}`;
    }
    if (options.body !== undefined) {
      headers["content-type"] = "application/json";
    }
    const response = await this.fetchImpl(url, {
      method,
      headers,
      ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
      ...(options.signal ? { signal: options.signal } : {}),
    });
    const text = await response.text();
    let data: T | null = null;
    if (text.length > 0) {
      try {
        data = JSON.parse(text) as T;
      } catch {
        data = null;
      }
    }
    return {
      ok: response.ok,
      status: response.status,
      headers: response.headers,
      data,
      text,
      response,
    };
  }

  async requestOrThrow<T = unknown>(
    method: string,
    path: string,
    options: VifApiRequestOptions = {},
  ): Promise<VifApiResponse<T>> {
    const result = await this.request<T>(method, path, options);
    if (!result.ok) {
      const body = result.data;
      const code =
        body && typeof body === "object" && "code" in body && typeof body.code === "string"
          ? body.code
          : null;
      throw new VifApiError({
        status: result.status,
        code,
        body,
        message: `Vif API ${method} ${path} failed with ${result.status}`,
      });
    }
    return result;
  }

  getDocs(options: VifApiRequestOptions = {}): Promise<VifApiResponse> {
    return this.request("GET", "/docs", options);
  }

  getHealth(options: VifApiRequestOptions = {}): Promise<VifApiResponse> {
    return this.request("GET", "/health", options);
  }

  getHealthz(options: VifApiRequestOptions = {}): Promise<VifApiResponse> {
    return this.request("GET", "/healthz", options);
  }

  postInternalObservabilityTestError(options: VifApiRequestOptions = {}): Promise<VifApiResponse> {
    return this.request("POST", "/internal/observability/test-error", options);
  }

  getOpenapiJson(options: VifApiRequestOptions = {}): Promise<VifApiResponse> {
    return this.request("GET", "/openapi.json", options);
  }

  getReadyz(options: VifApiRequestOptions = {}): Promise<VifApiResponse> {
    return this.request("GET", "/readyz", options);
  }

  postV1AuthInvitesAccept(options: VifApiRequestOptions = {}): Promise<VifApiResponse> {
    return this.request("POST", "/v1/auth/invites/accept", options);
  }

  getV1AuthInvitesByToken(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { token: string } },
  ): Promise<VifApiResponse> {
    return this.request("GET", "/v1/auth/invites/{token}", options);
  }

  postV1AuthLogin(options: VifApiRequestOptions = {}): Promise<VifApiResponse> {
    return this.request("POST", "/v1/auth/login", options);
  }

  postV1AuthLogout(options: VifApiRequestOptions = {}): Promise<VifApiResponse> {
    return this.request("POST", "/v1/auth/logout", options);
  }

  postV1AuthMfaEnable(options: VifApiRequestOptions = {}): Promise<VifApiResponse> {
    return this.request("POST", "/v1/auth/mfa/enable", options);
  }

  postV1AuthMfaSetup(options: VifApiRequestOptions = {}): Promise<VifApiResponse> {
    return this.request("POST", "/v1/auth/mfa/setup", options);
  }

  postV1AuthMfaVerify(options: VifApiRequestOptions = {}): Promise<VifApiResponse> {
    return this.request("POST", "/v1/auth/mfa/verify", options);
  }

  postV1AuthRealtimeToken(options: VifApiRequestOptions = {}): Promise<VifApiResponse> {
    return this.request("POST", "/v1/auth/realtime-token", options);
  }

  getV1Me(options: VifApiRequestOptions = {}): Promise<VifApiResponse> {
    return this.request("GET", "/v1/me", options);
  }

  getV1Meta(options: VifApiRequestOptions = {}): Promise<VifApiResponse> {
    return this.request("GET", "/v1/meta", options);
  }

  getV1PublicGuestsExportsByToken(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { token: string } },
  ): Promise<VifApiResponse> {
    return this.request("GET", "/v1/public/guests/exports/{token}", options);
  }

  getV1PublicStatus(options: VifApiRequestOptions = {}): Promise<VifApiResponse> {
    return this.request("GET", "/v1/public/status", options);
  }

  getV1PublicVenuesBySlug(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { slug: string } },
  ): Promise<VifApiResponse> {
    return this.request("GET", "/v1/public/venues/{slug}", options);
  }

  getV1PublicVenuesBySlugAvailability(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { slug: string } },
  ): Promise<VifApiResponse> {
    return this.request("GET", "/v1/public/venues/{slug}/availability", options);
  }

  getV1PublicVenuesBySlugMenu(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { slug: string } },
  ): Promise<VifApiResponse> {
    return this.request("GET", "/v1/public/venues/{slug}/menu", options);
  }

  postV1PublicVenuesBySlugReservations(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { slug: string } },
  ): Promise<VifApiResponse> {
    return this.request("POST", "/v1/public/venues/{slug}/reservations", options);
  }

  getV1PublicVenuesBySlugReservationsByCode(
    options: Omit<VifApiRequestOptions, "pathParams"> & {
      pathParams: { slug: string; code: string };
    },
  ): Promise<VifApiResponse> {
    return this.request("GET", "/v1/public/venues/{slug}/reservations/{code}", options);
  }

  postV1PublicVenuesBySlugReservationsByCodeCancel(
    options: Omit<VifApiRequestOptions, "pathParams"> & {
      pathParams: { slug: string; code: string };
    },
  ): Promise<VifApiResponse> {
    return this.request("POST", "/v1/public/venues/{slug}/reservations/{code}/cancel", options);
  }

  getV1ReportsExportsByToken(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { token: string } },
  ): Promise<VifApiResponse> {
    return this.request("GET", "/v1/reports/exports/{token}", options);
  }

  getV1TenantsByTenantIdCompliance(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { tenantId: string } },
  ): Promise<VifApiResponse> {
    return this.request("GET", "/v1/tenants/{tenantId}/compliance", options);
  }

  postV1TenantsByTenantIdComplianceRetentionRun(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { tenantId: string } },
  ): Promise<VifApiResponse> {
    return this.request("POST", "/v1/tenants/{tenantId}/compliance/retention/run", options);
  }

  postV1TenantsByTenantIdInvites(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { tenantId: string } },
  ): Promise<VifApiResponse> {
    return this.request("POST", "/v1/tenants/{tenantId}/invites", options);
  }

  patchV1TenantsByTenantIdMembershipsByMembershipId(
    options: Omit<VifApiRequestOptions, "pathParams"> & {
      pathParams: { tenantId: string; membershipId: string };
    },
  ): Promise<VifApiResponse> {
    return this.request("PATCH", "/v1/tenants/{tenantId}/memberships/{membershipId}", options);
  }

  getV1TenantsByTenantIdStaff(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { tenantId: string } },
  ): Promise<VifApiResponse> {
    return this.request("GET", "/v1/tenants/{tenantId}/staff", options);
  }

  getV1TenantsByTenantIdVenues(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { tenantId: string } },
  ): Promise<VifApiResponse> {
    return this.request("GET", "/v1/tenants/{tenantId}/venues", options);
  }

  getV1VenuesByVenueId(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("GET", "/v1/venues/{venueId}", options);
  }

  patchV1VenuesByVenueId(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("PATCH", "/v1/venues/{venueId}", options);
  }

  getV1VenuesByVenueId86(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("GET", "/v1/venues/{venueId}/86", options);
  }

  postV1VenuesByVenueId86(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("POST", "/v1/venues/{venueId}/86", options);
  }

  deleteV1VenuesByVenueId86ById(
    options: Omit<VifApiRequestOptions, "pathParams"> & {
      pathParams: { venueId: string; id: string };
    },
  ): Promise<VifApiResponse> {
    return this.request("DELETE", "/v1/venues/{venueId}/86/{id}", options);
  }

  postV1VenuesByVenueId86ByIdRetry(
    options: Omit<VifApiRequestOptions, "pathParams"> & {
      pathParams: { venueId: string; id: string };
    },
  ): Promise<VifApiResponse> {
    return this.request("POST", "/v1/venues/{venueId}/86/{id}/retry", options);
  }

  postV1VenuesByVenueIdApprovals(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("POST", "/v1/venues/{venueId}/approvals", options);
  }

  getV1VenuesByVenueIdAudit(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("GET", "/v1/venues/{venueId}/audit", options);
  }

  getV1VenuesByVenueIdAvailability(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("GET", "/v1/venues/{venueId}/availability", options);
  }

  getV1VenuesByVenueIdChecksByCheckId(
    options: Omit<VifApiRequestOptions, "pathParams"> & {
      pathParams: { venueId: string; checkId: string };
    },
  ): Promise<VifApiResponse> {
    return this.request("GET", "/v1/venues/{venueId}/checks/{checkId}", options);
  }

  postV1VenuesByVenueIdChecksByCheckIdClose(
    options: Omit<VifApiRequestOptions, "pathParams"> & {
      pathParams: { venueId: string; checkId: string };
    },
  ): Promise<VifApiResponse> {
    return this.request("POST", "/v1/venues/{venueId}/checks/{checkId}/close", options);
  }

  postV1VenuesByVenueIdChecksByCheckIdComps(
    options: Omit<VifApiRequestOptions, "pathParams"> & {
      pathParams: { venueId: string; checkId: string };
    },
  ): Promise<VifApiResponse> {
    return this.request("POST", "/v1/venues/{venueId}/checks/{checkId}/comps", options);
  }

  postV1VenuesByVenueIdChecksByCheckIdDiscounts(
    options: Omit<VifApiRequestOptions, "pathParams"> & {
      pathParams: { venueId: string; checkId: string };
    },
  ): Promise<VifApiResponse> {
    return this.request("POST", "/v1/venues/{venueId}/checks/{checkId}/discounts", options);
  }

  postV1VenuesByVenueIdChecksByCheckIdItemsByItemIdVoid(
    options: Omit<VifApiRequestOptions, "pathParams"> & {
      pathParams: { venueId: string; checkId: string; itemId: string };
    },
  ): Promise<VifApiResponse> {
    return this.request(
      "POST",
      "/v1/venues/{venueId}/checks/{checkId}/items/{itemId}/void",
      options,
    );
  }

  postV1VenuesByVenueIdChecksByCheckIdReopen(
    options: Omit<VifApiRequestOptions, "pathParams"> & {
      pathParams: { venueId: string; checkId: string };
    },
  ): Promise<VifApiResponse> {
    return this.request("POST", "/v1/venues/{venueId}/checks/{checkId}/reopen", options);
  }

  putV1VenuesByVenueIdChecksByCheckIdSplits(
    options: Omit<VifApiRequestOptions, "pathParams"> & {
      pathParams: { venueId: string; checkId: string };
    },
  ): Promise<VifApiResponse> {
    return this.request("PUT", "/v1/venues/{venueId}/checks/{checkId}/splits", options);
  }

  deleteV1VenuesByVenueIdChecksByCheckIdSplits(
    options: Omit<VifApiRequestOptions, "pathParams"> & {
      pathParams: { venueId: string; checkId: string };
    },
  ): Promise<VifApiResponse> {
    return this.request("DELETE", "/v1/venues/{venueId}/checks/{checkId}/splits", options);
  }

  postV1VenuesByVenueIdChecksByCheckIdSplitsPreview(
    options: Omit<VifApiRequestOptions, "pathParams"> & {
      pathParams: { venueId: string; checkId: string };
    },
  ): Promise<VifApiResponse> {
    return this.request("POST", "/v1/venues/{venueId}/checks/{checkId}/splits/preview", options);
  }

  getV1VenuesByVenueIdClose(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("GET", "/v1/venues/{venueId}/close", options);
  }

  postV1VenuesByVenueIdClose(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("POST", "/v1/venues/{venueId}/close", options);
  }

  postV1VenuesByVenueIdCloseReopen(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("POST", "/v1/venues/{venueId}/close/reopen", options);
  }

  postV1VenuesByVenueIdCloseByCloseIdExport(
    options: Omit<VifApiRequestOptions, "pathParams"> & {
      pathParams: { venueId: string; closeId: string };
    },
  ): Promise<VifApiResponse> {
    return this.request("POST", "/v1/venues/{venueId}/close/{closeId}/export", options);
  }

  getV1VenuesByVenueIdFeatureFlags(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("GET", "/v1/venues/{venueId}/feature-flags", options);
  }

  getV1VenuesByVenueIdFloors(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("GET", "/v1/venues/{venueId}/floors", options);
  }

  postV1VenuesByVenueIdFloors(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("POST", "/v1/venues/{venueId}/floors", options);
  }

  getV1VenuesByVenueIdFloorsEvents(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("GET", "/v1/venues/{venueId}/floors/events", options);
  }

  getV1VenuesByVenueIdFloorsByFloorId(
    options: Omit<VifApiRequestOptions, "pathParams"> & {
      pathParams: { venueId: string; floorId: string };
    },
  ): Promise<VifApiResponse> {
    return this.request("GET", "/v1/venues/{venueId}/floors/{floorId}", options);
  }

  putV1VenuesByVenueIdFloorsByFloorId(
    options: Omit<VifApiRequestOptions, "pathParams"> & {
      pathParams: { venueId: string; floorId: string };
    },
  ): Promise<VifApiResponse> {
    return this.request("PUT", "/v1/venues/{venueId}/floors/{floorId}", options);
  }

  deleteV1VenuesByVenueIdFloorsByFloorId(
    options: Omit<VifApiRequestOptions, "pathParams"> & {
      pathParams: { venueId: string; floorId: string };
    },
  ): Promise<VifApiResponse> {
    return this.request("DELETE", "/v1/venues/{venueId}/floors/{floorId}", options);
  }

  postV1VenuesByVenueIdFloorsByFloorIdPublish(
    options: Omit<VifApiRequestOptions, "pathParams"> & {
      pathParams: { venueId: string; floorId: string };
    },
  ): Promise<VifApiResponse> {
    return this.request("POST", "/v1/venues/{venueId}/floors/{floorId}/publish", options);
  }

  getV1VenuesByVenueIdGuests(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("GET", "/v1/venues/{venueId}/guests", options);
  }

  postV1VenuesByVenueIdGuests(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("POST", "/v1/venues/{venueId}/guests", options);
  }

  getV1VenuesByVenueIdGuestsDuplicates(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("GET", "/v1/venues/{venueId}/guests/duplicates", options);
  }

  getV1VenuesByVenueIdGuestsById(
    options: Omit<VifApiRequestOptions, "pathParams"> & {
      pathParams: { venueId: string; id: string };
    },
  ): Promise<VifApiResponse> {
    return this.request("GET", "/v1/venues/{venueId}/guests/{id}", options);
  }

  patchV1VenuesByVenueIdGuestsById(
    options: Omit<VifApiRequestOptions, "pathParams"> & {
      pathParams: { venueId: string; id: string };
    },
  ): Promise<VifApiResponse> {
    return this.request("PATCH", "/v1/venues/{venueId}/guests/{id}", options);
  }

  postV1VenuesByVenueIdGuestsByIdAnonymize(
    options: Omit<VifApiRequestOptions, "pathParams"> & {
      pathParams: { venueId: string; id: string };
    },
  ): Promise<VifApiResponse> {
    return this.request("POST", "/v1/venues/{venueId}/guests/{id}/anonymize", options);
  }

  postV1VenuesByVenueIdGuestsByIdConsent(
    options: Omit<VifApiRequestOptions, "pathParams"> & {
      pathParams: { venueId: string; id: string };
    },
  ): Promise<VifApiResponse> {
    return this.request("POST", "/v1/venues/{venueId}/guests/{id}/consent", options);
  }

  postV1VenuesByVenueIdGuestsByIdExport(
    options: Omit<VifApiRequestOptions, "pathParams"> & {
      pathParams: { venueId: string; id: string };
    },
  ): Promise<VifApiResponse> {
    return this.request("POST", "/v1/venues/{venueId}/guests/{id}/export", options);
  }

  postV1VenuesByVenueIdGuestsByIdLegalHold(
    options: Omit<VifApiRequestOptions, "pathParams"> & {
      pathParams: { venueId: string; id: string };
    },
  ): Promise<VifApiResponse> {
    return this.request("POST", "/v1/venues/{venueId}/guests/{id}/legal-hold", options);
  }

  postV1VenuesByVenueIdGuestsByIdMerge(
    options: Omit<VifApiRequestOptions, "pathParams"> & {
      pathParams: { venueId: string; id: string };
    },
  ): Promise<VifApiResponse> {
    return this.request("POST", "/v1/venues/{venueId}/guests/{id}/merge", options);
  }

  getV1VenuesByVenueIdHostBoard(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("GET", "/v1/venues/{venueId}/host-board", options);
  }

  postV1VenuesByVenueIdHostBoardBlock(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("POST", "/v1/venues/{venueId}/host-board/block", options);
  }

  getV1VenuesByVenueIdHostBoardEvents(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("GET", "/v1/venues/{venueId}/host-board/events", options);
  }

  postV1VenuesByVenueIdHostBoardMerge(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("POST", "/v1/venues/{venueId}/host-board/merge", options);
  }

  postV1VenuesByVenueIdHostBoardSeat(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("POST", "/v1/venues/{venueId}/host-board/seat", options);
  }

  postV1VenuesByVenueIdHostBoardTransfer(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("POST", "/v1/venues/{venueId}/host-board/transfer", options);
  }

  postV1VenuesByVenueIdHubHeartbeat(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("POST", "/v1/venues/{venueId}/hub/heartbeat", options);
  }

  postV1VenuesByVenueIdIntegrationsLightspeedConnect(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("POST", "/v1/venues/{venueId}/integrations/lightspeed/connect", options);
  }

  postV1VenuesByVenueIdIntegrationsLightspeedDisconnect(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("POST", "/v1/venues/{venueId}/integrations/lightspeed/disconnect", options);
  }

  postV1VenuesByVenueIdIntegrationsLightspeedRetry(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("POST", "/v1/venues/{venueId}/integrations/lightspeed/retry", options);
  }

  getV1VenuesByVenueIdIntegrationsLightspeedStatus(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("GET", "/v1/venues/{venueId}/integrations/lightspeed/status", options);
  }

  postV1VenuesByVenueIdIntegrationsLightspeedSync(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("POST", "/v1/venues/{venueId}/integrations/lightspeed/sync", options);
  }

  postV1VenuesByVenueIdIntegrationsMonerisConnect(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("POST", "/v1/venues/{venueId}/integrations/moneris/connect", options);
  }

  postV1VenuesByVenueIdIntegrationsMonerisDisconnect(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("POST", "/v1/venues/{venueId}/integrations/moneris/disconnect", options);
  }

  postV1VenuesByVenueIdIntegrationsMonerisRetry(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("POST", "/v1/venues/{venueId}/integrations/moneris/retry", options);
  }

  getV1VenuesByVenueIdIntegrationsMonerisStatus(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("GET", "/v1/venues/{venueId}/integrations/moneris/status", options);
  }

  postV1VenuesByVenueIdIntegrationsMonerisSync(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("POST", "/v1/venues/{venueId}/integrations/moneris/sync", options);
  }

  postV1VenuesByVenueIdIntegrationsMonerisTerminals(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("POST", "/v1/venues/{venueId}/integrations/moneris/terminals", options);
  }

  deleteV1VenuesByVenueIdIntegrationsMonerisTerminalsByTerminalId(
    options: Omit<VifApiRequestOptions, "pathParams"> & {
      pathParams: { venueId: string; terminalId: string };
    },
  ): Promise<VifApiResponse> {
    return this.request(
      "DELETE",
      "/v1/venues/{venueId}/integrations/moneris/terminals/{terminalId}",
      options,
    );
  }

  postV1VenuesByVenueIdIntegrationsMonerisTerminalsByTerminalIdHealth(
    options: Omit<VifApiRequestOptions, "pathParams"> & {
      pathParams: { venueId: string; terminalId: string };
    },
  ): Promise<VifApiResponse> {
    return this.request(
      "POST",
      "/v1/venues/{venueId}/integrations/moneris/terminals/{terminalId}/health",
      options,
    );
  }

  postV1VenuesByVenueIdIntegrationsNotificationsConnect(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("POST", "/v1/venues/{venueId}/integrations/notifications/connect", options);
  }

  postV1VenuesByVenueIdIntegrationsNotificationsDisconnect(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request(
      "POST",
      "/v1/venues/{venueId}/integrations/notifications/disconnect",
      options,
    );
  }

  getV1VenuesByVenueIdIntegrationsNotificationsStatus(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("GET", "/v1/venues/{venueId}/integrations/notifications/status", options);
  }

  postV1VenuesByVenueIdIntegrationsQuickbooksConnect(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("POST", "/v1/venues/{venueId}/integrations/quickbooks/connect", options);
  }

  postV1VenuesByVenueIdIntegrationsQuickbooksDisconnect(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("POST", "/v1/venues/{venueId}/integrations/quickbooks/disconnect", options);
  }

  getV1VenuesByVenueIdIntegrationsQuickbooksStatus(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("GET", "/v1/venues/{venueId}/integrations/quickbooks/status", options);
  }

  postV1VenuesByVenueIdKdsCoursesReady(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("POST", "/v1/venues/{venueId}/kds/courses/ready", options);
  }

  getV1VenuesByVenueIdKdsTickets(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("GET", "/v1/venues/{venueId}/kds/tickets", options);
  }

  postV1VenuesByVenueIdKdsTicketsByTicketIdBump(
    options: Omit<VifApiRequestOptions, "pathParams"> & {
      pathParams: { venueId: string; ticketId: string };
    },
  ): Promise<VifApiResponse> {
    return this.request("POST", "/v1/venues/{venueId}/kds/tickets/{ticketId}/bump", options);
  }

  postV1VenuesByVenueIdKdsTicketsByTicketIdRecall(
    options: Omit<VifApiRequestOptions, "pathParams"> & {
      pathParams: { venueId: string; ticketId: string };
    },
  ): Promise<VifApiResponse> {
    return this.request("POST", "/v1/venues/{venueId}/kds/tickets/{ticketId}/recall", options);
  }

  getV1VenuesByVenueIdMenus(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("GET", "/v1/venues/{venueId}/menus", options);
  }

  postV1VenuesByVenueIdMenus(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("POST", "/v1/venues/{venueId}/menus", options);
  }

  getV1VenuesByVenueIdMenusAllergenSheet(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("GET", "/v1/venues/{venueId}/menus/allergen-sheet", options);
  }

  getV1VenuesByVenueIdMenusEvents(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("GET", "/v1/venues/{venueId}/menus/events", options);
  }

  getV1VenuesByVenueIdMenusByMenuId(
    options: Omit<VifApiRequestOptions, "pathParams"> & {
      pathParams: { venueId: string; menuId: string };
    },
  ): Promise<VifApiResponse> {
    return this.request("GET", "/v1/venues/{venueId}/menus/{menuId}", options);
  }

  putV1VenuesByVenueIdMenusByMenuId(
    options: Omit<VifApiRequestOptions, "pathParams"> & {
      pathParams: { venueId: string; menuId: string };
    },
  ): Promise<VifApiResponse> {
    return this.request("PUT", "/v1/venues/{venueId}/menus/{menuId}", options);
  }

  postV1VenuesByVenueIdMenusByMenuIdCategories(
    options: Omit<VifApiRequestOptions, "pathParams"> & {
      pathParams: { venueId: string; menuId: string };
    },
  ): Promise<VifApiResponse> {
    return this.request("POST", "/v1/venues/{venueId}/menus/{menuId}/categories", options);
  }

  patchV1VenuesByVenueIdMenusByMenuIdCategoriesByCategoryId(
    options: Omit<VifApiRequestOptions, "pathParams"> & {
      pathParams: { venueId: string; menuId: string; categoryId: string };
    },
  ): Promise<VifApiResponse> {
    return this.request(
      "PATCH",
      "/v1/venues/{venueId}/menus/{menuId}/categories/{categoryId}",
      options,
    );
  }

  deleteV1VenuesByVenueIdMenusByMenuIdCategoriesByCategoryId(
    options: Omit<VifApiRequestOptions, "pathParams"> & {
      pathParams: { venueId: string; menuId: string; categoryId: string };
    },
  ): Promise<VifApiResponse> {
    return this.request(
      "DELETE",
      "/v1/venues/{venueId}/menus/{menuId}/categories/{categoryId}",
      options,
    );
  }

  postV1VenuesByVenueIdMenusByMenuIdDraft(
    options: Omit<VifApiRequestOptions, "pathParams"> & {
      pathParams: { venueId: string; menuId: string };
    },
  ): Promise<VifApiResponse> {
    return this.request("POST", "/v1/venues/{venueId}/menus/{menuId}/draft", options);
  }

  postV1VenuesByVenueIdMenusByMenuIdItems(
    options: Omit<VifApiRequestOptions, "pathParams"> & {
      pathParams: { venueId: string; menuId: string };
    },
  ): Promise<VifApiResponse> {
    return this.request("POST", "/v1/venues/{venueId}/menus/{menuId}/items", options);
  }

  patchV1VenuesByVenueIdMenusByMenuIdItemsByItemId(
    options: Omit<VifApiRequestOptions, "pathParams"> & {
      pathParams: { venueId: string; menuId: string; itemId: string };
    },
  ): Promise<VifApiResponse> {
    return this.request("PATCH", "/v1/venues/{venueId}/menus/{menuId}/items/{itemId}", options);
  }

  deleteV1VenuesByVenueIdMenusByMenuIdItemsByItemId(
    options: Omit<VifApiRequestOptions, "pathParams"> & {
      pathParams: { venueId: string; menuId: string; itemId: string };
    },
  ): Promise<VifApiResponse> {
    return this.request("DELETE", "/v1/venues/{venueId}/menus/{menuId}/items/{itemId}", options);
  }

  postV1VenuesByVenueIdMenusByMenuIdItemsByItemIdModifierGroups(
    options: Omit<VifApiRequestOptions, "pathParams"> & {
      pathParams: { venueId: string; menuId: string; itemId: string };
    },
  ): Promise<VifApiResponse> {
    return this.request(
      "POST",
      "/v1/venues/{venueId}/menus/{menuId}/items/{itemId}/modifier-groups",
      options,
    );
  }

  patchV1VenuesByVenueIdMenusByMenuIdModifierGroupsByGroupId(
    options: Omit<VifApiRequestOptions, "pathParams"> & {
      pathParams: { venueId: string; menuId: string; groupId: string };
    },
  ): Promise<VifApiResponse> {
    return this.request(
      "PATCH",
      "/v1/venues/{venueId}/menus/{menuId}/modifier-groups/{groupId}",
      options,
    );
  }

  deleteV1VenuesByVenueIdMenusByMenuIdModifierGroupsByGroupId(
    options: Omit<VifApiRequestOptions, "pathParams"> & {
      pathParams: { venueId: string; menuId: string; groupId: string };
    },
  ): Promise<VifApiResponse> {
    return this.request(
      "DELETE",
      "/v1/venues/{venueId}/menus/{menuId}/modifier-groups/{groupId}",
      options,
    );
  }

  postV1VenuesByVenueIdMenusByMenuIdModifierGroupsByGroupIdOptions(
    options: Omit<VifApiRequestOptions, "pathParams"> & {
      pathParams: { venueId: string; menuId: string; groupId: string };
    },
  ): Promise<VifApiResponse> {
    return this.request(
      "POST",
      "/v1/venues/{venueId}/menus/{menuId}/modifier-groups/{groupId}/options",
      options,
    );
  }

  patchV1VenuesByVenueIdMenusByMenuIdModifierOptionsByOptionId(
    options: Omit<VifApiRequestOptions, "pathParams"> & {
      pathParams: { venueId: string; menuId: string; optionId: string };
    },
  ): Promise<VifApiResponse> {
    return this.request(
      "PATCH",
      "/v1/venues/{venueId}/menus/{menuId}/modifier-options/{optionId}",
      options,
    );
  }

  deleteV1VenuesByVenueIdMenusByMenuIdModifierOptionsByOptionId(
    options: Omit<VifApiRequestOptions, "pathParams"> & {
      pathParams: { venueId: string; menuId: string; optionId: string };
    },
  ): Promise<VifApiResponse> {
    return this.request(
      "DELETE",
      "/v1/venues/{venueId}/menus/{menuId}/modifier-options/{optionId}",
      options,
    );
  }

  postV1VenuesByVenueIdMenusByMenuIdPublish(
    options: Omit<VifApiRequestOptions, "pathParams"> & {
      pathParams: { venueId: string; menuId: string };
    },
  ): Promise<VifApiResponse> {
    return this.request("POST", "/v1/venues/{venueId}/menus/{menuId}/publish", options);
  }

  postV1VenuesByVenueIdNotificationsMarketing(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("POST", "/v1/venues/{venueId}/notifications/marketing", options);
  }

  postV1VenuesByVenueIdNotificationsProcess(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("POST", "/v1/venues/{venueId}/notifications/process", options);
  }

  postV1VenuesByVenueIdNotificationsRetry(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("POST", "/v1/venues/{venueId}/notifications/retry", options);
  }

  postV1VenuesByVenueIdObservabilityAlertsEvaluate(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("POST", "/v1/venues/{venueId}/observability/alerts/evaluate", options);
  }

  getV1VenuesByVenueIdObservabilityDiagnostics(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("GET", "/v1/venues/{venueId}/observability/diagnostics", options);
  }

  getV1VenuesByVenueIdObservabilityLogBundle(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("GET", "/v1/venues/{venueId}/observability/log-bundle", options);
  }

  getV1VenuesByVenueIdObservabilityOverview(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("GET", "/v1/venues/{venueId}/observability/overview", options);
  }

  getV1VenuesByVenueIdOrdering(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("GET", "/v1/venues/{venueId}/ordering", options);
  }

  postV1VenuesByVenueIdOrderingSend(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("POST", "/v1/venues/{venueId}/ordering/send", options);
  }

  postV1VenuesByVenueIdOrderingSendsBySendIdUndo(
    options: Omit<VifApiRequestOptions, "pathParams"> & {
      pathParams: { venueId: string; sendId: string };
    },
  ): Promise<VifApiResponse> {
    return this.request("POST", "/v1/venues/{venueId}/ordering/sends/{sendId}/undo", options);
  }

  getV1VenuesByVenueIdPayments(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("GET", "/v1/venues/{venueId}/payments", options);
  }

  getV1VenuesByVenueIdPaymentsContext(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("GET", "/v1/venues/{venueId}/payments/context", options);
  }

  postV1VenuesByVenueIdPaymentsIntent(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("POST", "/v1/venues/{venueId}/payments/intent", options);
  }

  postV1VenuesByVenueIdPaymentsIntentByIdReceipt(
    options: Omit<VifApiRequestOptions, "pathParams"> & {
      pathParams: { venueId: string; id: string };
    },
  ): Promise<VifApiResponse> {
    return this.request("POST", "/v1/venues/{venueId}/payments/intent/{id}/receipt", options);
  }

  postV1VenuesByVenueIdPaymentsByIdRefund(
    options: Omit<VifApiRequestOptions, "pathParams"> & {
      pathParams: { venueId: string; id: string };
    },
  ): Promise<VifApiResponse> {
    return this.request("POST", "/v1/venues/{venueId}/payments/{id}/refund", options);
  }

  getV1VenuesByVenueIdRealtimeEvents(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("GET", "/v1/venues/{venueId}/realtime/events", options);
  }

  getV1VenuesByVenueIdRealtimePresence(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("GET", "/v1/venues/{venueId}/realtime/presence", options);
  }

  getV1VenuesByVenueIdReportsSummary(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("GET", "/v1/venues/{venueId}/reports/summary", options);
  }

  getV1VenuesByVenueIdReportsByReport(
    options: Omit<VifApiRequestOptions, "pathParams"> & {
      pathParams: { venueId: string; report: string };
    },
  ): Promise<VifApiResponse> {
    return this.request("GET", "/v1/venues/{venueId}/reports/{report}", options);
  }

  postV1VenuesByVenueIdReportsByReportExport(
    options: Omit<VifApiRequestOptions, "pathParams"> & {
      pathParams: { venueId: string; report: string };
    },
  ): Promise<VifApiResponse> {
    return this.request("POST", "/v1/venues/{venueId}/reports/{report}/export", options);
  }

  getV1VenuesByVenueIdReservations(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("GET", "/v1/venues/{venueId}/reservations", options);
  }

  postV1VenuesByVenueIdReservations(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("POST", "/v1/venues/{venueId}/reservations", options);
  }

  getV1VenuesByVenueIdReservationsMetrics(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("GET", "/v1/venues/{venueId}/reservations/metrics", options);
  }

  postV1VenuesByVenueIdReservationsRemindersRun(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("POST", "/v1/venues/{venueId}/reservations/reminders/run", options);
  }

  patchV1VenuesByVenueIdReservationsById(
    options: Omit<VifApiRequestOptions, "pathParams"> & {
      pathParams: { venueId: string; id: string };
    },
  ): Promise<VifApiResponse> {
    return this.request("PATCH", "/v1/venues/{venueId}/reservations/{id}", options);
  }

  postV1VenuesByVenueIdReservationsByIdNoShow(
    options: Omit<VifApiRequestOptions, "pathParams"> & {
      pathParams: { venueId: string; id: string };
    },
  ): Promise<VifApiResponse> {
    return this.request("POST", "/v1/venues/{venueId}/reservations/{id}/no-show", options);
  }

  postV1VenuesByVenueIdReservationsByIdSeat(
    options: Omit<VifApiRequestOptions, "pathParams"> & {
      pathParams: { venueId: string; id: string };
    },
  ): Promise<VifApiResponse> {
    return this.request("POST", "/v1/venues/{venueId}/reservations/{id}/seat", options);
  }

  getV1VenuesByVenueIdSyncConflicts(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("GET", "/v1/venues/{venueId}/sync/conflicts", options);
  }

  postV1VenuesByVenueIdSyncConflictsByIdResolve(
    options: Omit<VifApiRequestOptions, "pathParams"> & {
      pathParams: { venueId: string; id: string };
    },
  ): Promise<VifApiResponse> {
    return this.request("POST", "/v1/venues/{venueId}/sync/conflicts/{id}/resolve", options);
  }

  getV1VenuesByVenueIdSyncOutbox(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("GET", "/v1/venues/{venueId}/sync/outbox", options);
  }

  postV1VenuesByVenueIdSyncProcess(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("POST", "/v1/venues/{venueId}/sync/process", options);
  }

  postV1VenuesByVenueIdSyncPush(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("POST", "/v1/venues/{venueId}/sync/push", options);
  }

  postV1VenuesByVenueIdSyncRetry(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("POST", "/v1/venues/{venueId}/sync/retry", options);
  }

  getV1VenuesByVenueIdSyncStatus(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("GET", "/v1/venues/{venueId}/sync/status", options);
  }

  getV1VenuesByVenueIdTraining(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("GET", "/v1/venues/{venueId}/training", options);
  }

  postV1VenuesByVenueIdTrainingReset(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("POST", "/v1/venues/{venueId}/training/reset", options);
  }

  getV1VenuesByVenueIdWaitlist(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("GET", "/v1/venues/{venueId}/waitlist", options);
  }

  postV1VenuesByVenueIdWaitlist(
    options: Omit<VifApiRequestOptions, "pathParams"> & { pathParams: { venueId: string } },
  ): Promise<VifApiResponse> {
    return this.request("POST", "/v1/venues/{venueId}/waitlist", options);
  }

  postV1VenuesByVenueIdWaitlistByIdCall(
    options: Omit<VifApiRequestOptions, "pathParams"> & {
      pathParams: { venueId: string; id: string };
    },
  ): Promise<VifApiResponse> {
    return this.request("POST", "/v1/venues/{venueId}/waitlist/{id}/call", options);
  }

  postV1VenuesByVenueIdWaitlistByIdSeat(
    options: Omit<VifApiRequestOptions, "pathParams"> & {
      pathParams: { venueId: string; id: string };
    },
  ): Promise<VifApiResponse> {
    return this.request("POST", "/v1/venues/{venueId}/waitlist/{id}/seat", options);
  }

  postV1WebhooksLightspeed(options: VifApiRequestOptions = {}): Promise<VifApiResponse> {
    return this.request("POST", "/v1/webhooks/lightspeed", options);
  }

  postV1WebhooksMoneris(options: VifApiRequestOptions = {}): Promise<VifApiResponse> {
    return this.request("POST", "/v1/webhooks/moneris", options);
  }

  postV1WebhooksPostmark(options: VifApiRequestOptions = {}): Promise<VifApiResponse> {
    return this.request("POST", "/v1/webhooks/postmark", options);
  }

  postV1WebhooksTwilio(options: VifApiRequestOptions = {}): Promise<VifApiResponse> {
    return this.request("POST", "/v1/webhooks/twilio", options);
  }
}

export function createVifApiClient(options: VifApiClientOptions = {}): VifApiClient {
  return new VifApiClient(options);
}
