import { Module } from "@nestjs/common";
import { AuthController } from "./auth.controller.js";
import { AuthGuard } from "./auth.guard.js";
import { AuthService } from "./auth.service.js";
import { MeController } from "./me.controller.js";
import { PolicyService } from "./policy.service.js";
import { SessionService } from "./session.service.js";
import { StaffService } from "./staff.service.js";
import { TenantsController } from "./tenants.controller.js";
import { VenuesController } from "./venues.controller.js";
import { VenuesService } from "./venues.service.js";

@Module({
  controllers: [AuthController, MeController, TenantsController, VenuesController],
  providers: [AuthService, AuthGuard, PolicyService, SessionService, StaffService, VenuesService],
  exports: [AuthService, SessionService, PolicyService, AuthGuard],
})
export class AuthModule {}
