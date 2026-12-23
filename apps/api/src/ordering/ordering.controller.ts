import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";
import type { FastifyRequest } from "fastify";
import { AuthGuard, CurrentActor } from "../auth/auth.guard.js";
import type { Actor } from "../auth/auth.types.js";
import { requestMeta } from "../auth/request-meta.js";
import { ProblemException, parseInput } from "../problem.js";
import { idempotencyKeySchema, sendOrderSchema, undoOrderSendSchema } from "./ordering.js";
import { OrderingService } from "./ordering.service.js";

function requireIdempotencyKey(request: FastifyRequest): string {
  const raw = request.headers["idempotency-key"];
  const value = Array.isArray(raw) ? raw[0] : raw;
  const parsed = idempotencyKeySchema.safeParse(value ?? "");
  if (!parsed.success) {
    throw new ProblemException("validation", {
      detail: "A valid Idempotency-Key header is required to send an order.",
      errors: [
        {
          field: "Idempotency-Key",
          code: "idempotency_key_required",
          message: "Send a unique Idempotency-Key header (8 to 200 characters).",
        },
      ],
    });
  }
  return parsed.data;
}

@Controller("v1/venues")
@UseGuards(AuthGuard)
export class OrderingController {
  constructor(@Inject(OrderingService) private readonly ordering: OrderingService) {}

  @Get(":venueId/ordering")
  getOrdering(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Req() request: FastifyRequest,
  ) {
    return this.ordering.getOrdering(actor, venueId, requestMeta(request));
  }

  @Post(":venueId/ordering/send")
  @HttpCode(HttpStatus.OK)
  sendOrder(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(sendOrderSchema, body);
    const idempotencyKey = requireIdempotencyKey(request);
    return this.ordering.sendOrder(actor, venueId, input, idempotencyKey, requestMeta(request));
  }

  @Post(":venueId/ordering/sends/:sendId/undo")
  @HttpCode(HttpStatus.OK)
  undoOrderSend(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Param("sendId") sendId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(undoOrderSendSchema, body ?? {});
    return this.ordering.undoSend(actor, venueId, sendId, input.reason, requestMeta(request));
  }
}
