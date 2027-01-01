import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Post,
  Put,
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
import { FloorEventsService } from "./floor-events.service.js";
import { floorCreateSchema, floorSaveSchema } from "./floor-plan.js";
import { FloorsService } from "./floors.service.js";

function includeDraftsFromQuery(query: unknown): boolean {
  if (!query || typeof query !== "object") {
    return false;
  }
  const record = query as Record<string, unknown>;
  const candidates = [record.includeDrafts, record.drafts, record.all, record.status];
  for (const raw of candidates) {
    if (typeof raw === "boolean") {
      return raw;
    }
    if (typeof raw === "string") {
      const normalized = raw.trim().toLowerCase();
      if (["1", "true", "all", "draft", "drafts"].includes(normalized)) {
        return true;
      }
    }
  }
  return false;
}

@Controller("v1/venues")
@UseGuards(AuthGuard)
export class FloorsController {
  constructor(
    @Inject(FloorsService) private readonly floors: FloorsService,
    @Inject(FloorEventsService) private readonly events: FloorEventsService,
    @Inject(PolicyService) private readonly policies: PolicyService,
  ) {}

  @Get(":venueId/floors")
  listFloors(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Query() query: unknown,
    @Req() request: FastifyRequest,
  ) {
    return this.floors.listFloors(
      actor,
      venueId,
      includeDraftsFromQuery(query),
      requestMeta(request),
    );
  }

  @Post(":venueId/floors")
  createFloor(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(floorCreateSchema, body);
    return this.floors.createFloor(actor, venueId, input, requestMeta(request));
  }

  /**
   * Server-sent event stream for device updates. The publish transaction
   * commits before the event is emitted, so connected devices can immediately
   * refetch the published layout.
   */
  @Get(":venueId/floors/events")
  async streamEvents(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Req() request: FastifyRequest,
    @Res() reply: FastifyReply,
  ): Promise<void> {
    await this.policies.assertVenueAccess(actor, venueId, requestMeta(request));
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
        raw.write(`event: floor.published\ndata: ${JSON.stringify(event)}\n\n`);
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

  @Get(":venueId/floors/:floorId")
  getFloor(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Param("floorId") floorId: string,
    @Req() request: FastifyRequest,
  ) {
    return this.floors.getFloor(actor, venueId, floorId, requestMeta(request));
  }

  @Put(":venueId/floors/:floorId")
  saveFloor(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Param("floorId") floorId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(floorSaveSchema, body);
    return this.floors.saveFloor(actor, venueId, floorId, input, requestMeta(request));
  }

  @Post(":venueId/floors/:floorId/publish")
  @HttpCode(HttpStatus.OK)
  publishFloor(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Param("floorId") floorId: string,
    @Req() request: FastifyRequest,
  ) {
    return this.floors.publishFloor(actor, venueId, floorId, requestMeta(request));
  }

  @Delete(":venueId/floors/:floorId")
  @HttpCode(HttpStatus.OK)
  deleteFloor(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Param("floorId") floorId: string,
    @Req() request: FastifyRequest,
  ) {
    return this.floors.deleteFloor(actor, venueId, floorId, requestMeta(request));
  }
}
