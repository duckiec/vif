import { Controller, Get, UseGuards } from "@nestjs/common";
import { AuthGuard, CurrentActor } from "./auth.guard.js";
import { type Actor, toMe } from "./auth.types.js";

@Controller("v1/me")
@UseGuards(AuthGuard)
export class MeController {
  @Get()
  getMe(@CurrentActor() actor: Actor) {
    return toMe(actor);
  }
}
