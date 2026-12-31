import {
  Body,
  Controller,
  Get,
  Headers,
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
  paymentContextQuerySchema,
  paymentIntentSchema,
  paymentReceiptSchema,
  paymentRefundSchema,
  paymentsListQuerySchema,
} from "./payments.js";
import { PaymentsService } from "./payments.service.js";

@Controller("v1/venues/:venueId/payments")
@UseGuards(AuthGuard)
export class PaymentsController {
  constructor(@Inject(PaymentsService) private readonly payments: PaymentsService) {}

  @Post("intent")
  @HttpCode(HttpStatus.OK)
  createIntent(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Body() body: unknown,
    @Headers("idempotency-key") idempotencyKey: string | undefined,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(paymentIntentSchema, body);
    return this.payments.createIntent(actor, venueId, input, idempotencyKey, requestMeta(request));
  }

  @Get("context")
  context(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Query() query: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(paymentContextQuerySchema, query ?? {});
    return this.payments.paymentContext(actor, venueId, input, requestMeta(request));
  }

  @Post("intent/:id/receipt")
  @HttpCode(HttpStatus.OK)
  receipt(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Param("id") intentId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(paymentReceiptSchema, body);
    return this.payments.recordReceipt(actor, venueId, intentId, input, requestMeta(request));
  }

  @Post(":id/refund")
  @HttpCode(HttpStatus.OK)
  refund(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Param("id") paymentId: string,
    @Body() body: unknown,
    @Headers("idempotency-key") idempotencyKey: string | undefined,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(paymentRefundSchema, body);
    return this.payments.refundPayment(
      actor,
      venueId,
      paymentId,
      input,
      idempotencyKey,
      requestMeta(request),
    );
  }

  @Get()
  list(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Query() query: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(paymentsListQuerySchema, query ?? {});
    return this.payments.listPayments(actor, venueId, input, requestMeta(request));
  }
}
