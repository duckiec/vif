import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import type { FastifyRequest } from "fastify";
import { AuthGuard, CurrentActor } from "../auth/auth.guard.js";
import type { Actor } from "../auth/auth.types.js";
import { requestMeta } from "../auth/request-meta.js";
import { parseInput } from "../problem.js";
import {
  resolveSyncConflictSchema,
  syncConflictQuerySchema,
  syncOutboxQuerySchema,
  syncProcessSchema,
  syncPushSchema,
  syncRetrySchema,
} from "./sync.js";
import { SyncService } from "./sync.service.js";

@Controller("v1/venues/:venueId/sync")
@UseGuards(AuthGuard)
export class SyncController {
  constructor(@Inject(SyncService) private readonly sync: SyncService) {}

  @Get("status")
  getStatus(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Req() request: FastifyRequest,
  ) {
    return this.sync.getStatus(actor, venueId, requestMeta(request));
  }

  @Get("conflicts")
  listConflicts(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Query() query: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(syncConflictQuerySchema, query ?? {});
    return this.sync.listConflicts(actor, venueId, input, requestMeta(request));
  }

  @Post("conflicts/:id/resolve")
  @HttpCode(HttpStatus.OK)
  resolveConflict(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Param("id") id: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(resolveSyncConflictSchema, body);
    return this.sync.resolveConflict(actor, venueId, id, input, requestMeta(request));
  }

  @Post("push")
  @HttpCode(HttpStatus.OK)
  push(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(syncPushSchema, body);
    return this.sync.push(actor, venueId, input, requestMeta(request));
  }

  @Post("retry")
  @HttpCode(HttpStatus.OK)
  retry(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(syncRetrySchema, body ?? {});
    return this.sync.retry(actor, venueId, input, requestMeta(request));
  }

  @Post("process")
  @HttpCode(HttpStatus.OK)
  process(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(syncProcessSchema, body ?? {});
    return this.sync.processWorkerJobs(actor, venueId, input, requestMeta(request));
  }

  @Get("outbox")
  listOutbox(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Query() query: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(syncOutboxQuerySchema, query ?? {});
    return this.sync.listOutbox(actor, venueId, input, requestMeta(request));
  }
}
