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
  Res,
  UseGuards,
} from "@nestjs/common";
import { apiSecurityHeaders } from "@vif/domain/security";
import type { FastifyReply, FastifyRequest } from "fastify";
import { AuthGuard, CurrentActor } from "../auth/auth.guard.js";
import type { Actor } from "../auth/auth.types.js";
import { PolicyService } from "../auth/policy.service.js";
import { requestMeta } from "../auth/request-meta.js";
import { corsHeadersForOrigin } from "../cors.js";
import { parseInput } from "../problem.js";
import {
  blockTableSchema,
  hostBoardQuerySchema,
  mergeTablesSchema,
  seatPartySchema,
  transferTableSchema,
} from "./host-board.js";
import { HostBoardService } from "./host-board.service.js";
import { HostBoardEventsService } from "./host-board-events.service.js";

@Controller("v1/venues")
@UseGuards(AuthGuard)
export class HostBoardController {
  constructor(
    @Inject(HostBoardService) private readonly board: HostBoardService,
    @Inject(HostBoardEventsService) private readonly events: HostBoardEventsService,
    @Inject(PolicyService) private readonly policies: PolicyService,
  ) {}

  @Get(":venueId/host-board")
  getHostBoard(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Query() query: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(hostBoardQuerySchema, query ?? {});
    return this.board.getHostBoard(actor, venueId, input.date, requestMeta(request));
  }

  @Get(":venueId/host-board/events")
  async streamEvents(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Req() request: FastifyRequest,
    @Res() reply: FastifyReply,
  ): Promise<void> {
    const meta = requestMeta(request);
    await this.policies.assertVenueAccess(actor, venueId, meta);
    await this.policies.assert(actor, "view_host_board", { readOnly: true }, meta, { venueId });
    const origin = typeof request.headers.origin === "string" ? request.headers.origin : undefined;
    reply.hijack();
    const raw = reply.raw;
    raw.writeHead(200, {
      ...corsHeadersForOrigin(origin),
      ...apiSecurityHeaders({ production: process.env.NODE_ENV === "production" }),
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no",
    });
    raw.write(`event: ready\ndata: ${JSON.stringify({ venueId })}\n\n`);
    const unsubscribe = this.events.subscribe(venueId, (event) => {
      try {
        raw.write(`event: host_board.updated\ndata: ${JSON.stringify(event)}\n\n`);
      } catch {
        // Ignore writes to a closing socket; the close handler cleans up.
      }
    });
    const heartbeat = setInterval(() => {
      try {
        raw.write(": ping\n\n");
      } catch {
        // Ignore heartbeat failures on a closing socket.
      }
    }, 15_000);
    heartbeat.unref?.();
    let closed = false;
    const cleanup = (): void => {
      if (closed) {
        return;
      }
      closed = true;
      clearInterval(heartbeat);
      unsubscribe();
      try {
        raw.end();
      } catch {
        // Socket already ended.
      }
    };
    raw.on("close", cleanup);
    raw.on("error", cleanup);
  }

  @Post(":venueId/host-board/seat")
  @HttpCode(HttpStatus.CREATED)
  seatParty(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(seatPartySchema, body);
    return this.board.seatParty(actor, venueId, input, requestMeta(request));
  }

  @Post(":venueId/host-board/transfer")
  @HttpCode(HttpStatus.OK)
  transferTable(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(transferTableSchema, body);
    return this.board.transferTable(actor, venueId, input, requestMeta(request));
  }

  @Post(":venueId/host-board/merge")
  @HttpCode(HttpStatus.OK)
  mergeTables(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(mergeTablesSchema, body);
    return this.board.mergeTables(actor, venueId, input, requestMeta(request));
  }

  @Post(":venueId/host-board/block")
  @HttpCode(HttpStatus.OK)
  setTableBlocked(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(blockTableSchema, body);
    return this.board.setTableBlocked(actor, venueId, input, requestMeta(request));
  }
}
