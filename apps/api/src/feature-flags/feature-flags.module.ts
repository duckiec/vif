import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { FeatureFlagsController } from "./feature-flags.controller.js";
import { FeatureFlagsService } from "./feature-flags.service.js";

@Module({
  imports: [AuthModule],
  controllers: [FeatureFlagsController],
  providers: [FeatureFlagsService],
  exports: [FeatureFlagsService],
})
export class FeatureFlagsModule {}
