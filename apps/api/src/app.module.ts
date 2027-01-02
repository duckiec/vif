import { Module } from "@nestjs/common";
import { ApprovalsModule } from "./approvals/approval.module.js";
import { AuthModule } from "./auth/auth.module.js";
import { Board86Module } from "./board86/board86.module.js";
import { ChecksModule } from "./checks/checks.module.js";
import { CloseModule } from "./close/close.module.js";
import { ComplianceModule } from "./compliance/compliance.module.js";
import { ConfigModule } from "./config/config.module.js";
import { DatabaseModule } from "./database/database.module.js";
import { FeatureFlagsModule } from "./feature-flags/feature-flags.module.js";
import { FloorsModule } from "./floors/floors.module.js";
import { GuestsModule } from "./guests/guests.module.js";
import { HealthModule } from "./health/health.module.js";
import { HostBoardModule } from "./host-board/host-board.module.js";
import { IntegrationsModule } from "./integrations/integrations.module.js";
import { KdsModule } from "./kds/kds.module.js";
import { MenusModule } from "./menus/menus.module.js";
import { MetaModule } from "./meta/meta.module.js";
import { NotificationsModule } from "./notifications/notifications.module.js";
import { ObservabilityModule } from "./observability/observability.module.js";
import { OrderingModule } from "./ordering/ordering.module.js";
import { PaymentsModule } from "./payments/payments.module.js";
import { RealtimeModule } from "./realtime/realtime.module.js";
import { RedisModule } from "./redis/redis.module.js";
import { ReportsModule } from "./reports/reports.module.js";
import { ReservationsModule } from "./reservations/reservations.module.js";
import { SyncModule } from "./sync/sync.module.js";
import { TrainingModule } from "./training/training.module.js";

@Module({
  imports: [
    ConfigModule,
    DatabaseModule,
    RedisModule,
    AuthModule,
    FeatureFlagsModule,
    FloorsModule,
    HostBoardModule,
    NotificationsModule,
    ReservationsModule,
    GuestsModule,
    MenusModule,
    ReportsModule,
    RealtimeModule,
    ApprovalsModule,
    OrderingModule,
    ChecksModule,
    KdsModule,
    Board86Module,
    SyncModule,
    IntegrationsModule,
    PaymentsModule,
    CloseModule,
    ComplianceModule,
    TrainingModule,
    HealthModule,
    MetaModule,
    ObservabilityModule,
  ],
})
export class AppModule {}
