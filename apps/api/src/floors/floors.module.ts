import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { FloorEventsService } from "./floor-events.service.js";
import { FloorsController } from "./floors.controller.js";
import { FloorsService } from "./floors.service.js";

@Module({
  imports: [AuthModule],
  controllers: [FloorsController],
  providers: [FloorsService, FloorEventsService],
  exports: [FloorsService],
})
export class FloorsModule {}
