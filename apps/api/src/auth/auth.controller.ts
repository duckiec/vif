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
  Res,
  UseGuards,
} from "@nestjs/common";
import { inviteAcceptSchema, loginSchema, mfaEnableSchema, mfaVerifySchema } from "@vif/domain";
import type { FastifyReply, FastifyRequest } from "fastify";
import { API_CONFIG } from "../config/config.module.js";
import type { ApiConfig } from "../env.js";
import { parseInput } from "../problem.js";
import { AuthGuard, CurrentActor } from "./auth.guard.js";
import { AuthService } from "./auth.service.js";
import type { Actor } from "./auth.types.js";
import { clearSessionCookie, serializeSessionCookie } from "./cookies.js";
import { requestMeta } from "./request-meta.js";

@Controller("v1/auth")
export class AuthController {
  constructor(
    @Inject(API_CONFIG) private readonly config: ApiConfig,
    @Inject(AuthService) private readonly auth: AuthService,
  ) {}

  private cookieOptions() {
    return {
      name: this.config.auth.cookieName,
      domain: this.config.auth.cookieDomain,
      secure: this.config.auth.secureCookies,
    };
  }

  private setSessionCookie(reply: FastifyReply, token: string): void {
    reply.header(
      "set-cookie",
      serializeSessionCookie(token, this.config.auth.sessionTtlSeconds, this.cookieOptions()),
    );
  }

  @Post("login")
  @HttpCode(HttpStatus.OK)
  async login(
    @Body() body: unknown,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const input = parseInput(loginSchema, body);
    const result = await this.auth.login(input, requestMeta(request));
    if (!result.mfaRequired) {
      this.setSessionCookie(reply, result.token);
    }
    return result;
  }

  @Post("mfa/verify")
  @HttpCode(HttpStatus.OK)
  async verifyMfa(
    @Body() body: unknown,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const input = parseInput(mfaVerifySchema, body);
    const result = await this.auth.verifyMfa(input, requestMeta(request));
    this.setSessionCookie(reply, result.token);
    return result;
  }

  @Post("mfa/setup")
  @HttpCode(HttpStatus.OK)
  @UseGuards(AuthGuard)
  setupMfa(@CurrentActor() actor: Actor) {
    return this.auth.setupMfa(actor);
  }

  @Post("mfa/enable")
  @HttpCode(HttpStatus.OK)
  @UseGuards(AuthGuard)
  async enableMfa(
    @CurrentActor() actor: Actor,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(mfaEnableSchema, body);
    return this.auth.enableMfa(actor, input.code, requestMeta(request));
  }

  @Post("realtime-token")
  @HttpCode(HttpStatus.OK)
  @UseGuards(AuthGuard)
  realtimeToken(@CurrentActor() actor: Actor) {
    return this.auth.issueRealtimeTicket(actor);
  }

  @Post("logout")
  @HttpCode(HttpStatus.OK)
  @UseGuards(AuthGuard)
  async logout(
    @CurrentActor() actor: Actor,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    await this.auth.logout(actor, requestMeta(request));
    reply.header("set-cookie", clearSessionCookie(this.cookieOptions()));
    return { ok: true };
  }

  @Get("invites/:token")
  previewInvite(@Param("token") token: string) {
    return this.auth.previewInvite(token);
  }

  @Post("invites/accept")
  @HttpCode(HttpStatus.OK)
  async acceptInvite(
    @Body() body: unknown,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const input = parseInput(inviteAcceptSchema, body);
    const session = await this.auth.acceptInvite(input, requestMeta(request));
    this.setSessionCookie(reply, session.token);
    return session;
  }
}
