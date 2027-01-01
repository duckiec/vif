import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Patch,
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
import { MenuEventsService } from "./menu-events.service.js";
import {
  menuAllergenSheetQuerySchema,
  menuCategoryCreateSchema,
  menuCategoryUpdateSchema,
  menuCreateSchema,
  menuItemCreateSchema,
  menuItemUpdateSchema,
  menuModifierGroupCreateSchema,
  menuModifierGroupUpdateSchema,
  menuModifierOptionCreateSchema,
  menuModifierOptionUpdateSchema,
  menuTreeSaveSchema,
} from "./menus.js";
import { MenusService } from "./menus.service.js";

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
export class MenusController {
  constructor(
    @Inject(MenusService) private readonly menus: MenusService,
    @Inject(MenuEventsService) private readonly events: MenuEventsService,
    @Inject(PolicyService) private readonly policies: PolicyService,
  ) {}

  @Get(":venueId/menus")
  listMenus(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Query() query: unknown,
    @Req() request: FastifyRequest,
  ) {
    return this.menus.listMenus(
      actor,
      venueId,
      includeDraftsFromQuery(query),
      requestMeta(request),
    );
  }

  @Post(":venueId/menus")
  @HttpCode(HttpStatus.CREATED)
  createMenu(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(menuCreateSchema, body);
    return this.menus.createMenu(actor, venueId, input, requestMeta(request));
  }

  @Get(":venueId/menus/events")
  async streamEvents(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Req() request: FastifyRequest,
    @Res() reply: FastifyReply,
  ): Promise<void> {
    const meta = requestMeta(request);
    await this.policies.assertVenueAccess(actor, venueId, meta);
    await this.policies.assert(actor, "view_menu", { readOnly: true }, meta, { venueId });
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
        raw.write(`event: menu.published\ndata: ${JSON.stringify(event)}\n\n`);
      } catch {
        // Ignore writes to a closing socket; close handler cleans up.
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

  @Get(":venueId/menus/allergen-sheet")
  async getAllergenSheet(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Query() query: unknown,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<Record<string, unknown> | string> {
    const input = parseInput(menuAllergenSheetQuerySchema, query ?? {});
    const result = await this.menus.getAllergenSheet(actor, venueId, input, requestMeta(request));
    if (
      "format" in result &&
      result.format === "csv" &&
      typeof result.filename === "string" &&
      typeof result.content === "string"
    ) {
      reply
        .header("content-type", "text/csv; charset=utf-8")
        .header("content-disposition", `attachment; filename="${result.filename}"`)
        .header("cache-control", "no-store");
      return result.content;
    }
    return result as Record<string, unknown>;
  }

  @Get(":venueId/menus/:menuId")
  getMenu(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Param("menuId") menuId: string,
    @Req() request: FastifyRequest,
  ) {
    return this.menus.getMenu(actor, venueId, menuId, requestMeta(request));
  }

  @Put(":venueId/menus/:menuId")
  saveMenuDraft(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Param("menuId") menuId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(menuTreeSaveSchema, body);
    return this.menus.saveMenuDraft(actor, venueId, menuId, input, requestMeta(request));
  }

  @Post(":venueId/menus/:menuId/draft")
  @HttpCode(HttpStatus.OK)
  createDraft(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Param("menuId") menuId: string,
    @Req() request: FastifyRequest,
  ) {
    return this.menus.createMenuDraft(actor, venueId, menuId, requestMeta(request));
  }

  @Post(":venueId/menus/:menuId/publish")
  @HttpCode(HttpStatus.OK)
  publishMenu(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Param("menuId") menuId: string,
    @Req() request: FastifyRequest,
  ) {
    return this.menus.publishMenu(actor, venueId, menuId, requestMeta(request));
  }

  @Post(":venueId/menus/:menuId/categories")
  @HttpCode(HttpStatus.CREATED)
  createCategory(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Param("menuId") menuId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(menuCategoryCreateSchema, body);
    return this.menus.createCategory(actor, venueId, menuId, input, requestMeta(request));
  }

  @Patch(":venueId/menus/:menuId/categories/:categoryId")
  updateCategory(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Param("menuId") menuId: string,
    @Param("categoryId") categoryId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(menuCategoryUpdateSchema, body);
    return this.menus.updateCategory(
      actor,
      venueId,
      menuId,
      categoryId,
      input,
      requestMeta(request),
    );
  }

  @Delete(":venueId/menus/:menuId/categories/:categoryId")
  deleteCategory(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Param("menuId") menuId: string,
    @Param("categoryId") categoryId: string,
    @Req() request: FastifyRequest,
  ) {
    return this.menus.deleteCategory(actor, venueId, menuId, categoryId, requestMeta(request));
  }

  @Post(":venueId/menus/:menuId/items")
  @HttpCode(HttpStatus.CREATED)
  createItem(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Param("menuId") menuId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(menuItemCreateSchema, body);
    return this.menus.createItem(actor, venueId, menuId, input, requestMeta(request));
  }

  @Patch(":venueId/menus/:menuId/items/:itemId")
  updateItem(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Param("menuId") menuId: string,
    @Param("itemId") itemId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(menuItemUpdateSchema, body);
    return this.menus.updateItem(actor, venueId, menuId, itemId, input, requestMeta(request));
  }

  @Delete(":venueId/menus/:menuId/items/:itemId")
  deleteItem(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Param("menuId") menuId: string,
    @Param("itemId") itemId: string,
    @Req() request: FastifyRequest,
  ) {
    return this.menus.deleteItem(actor, venueId, menuId, itemId, requestMeta(request));
  }

  @Post(":venueId/menus/:menuId/items/:itemId/modifier-groups")
  @HttpCode(HttpStatus.CREATED)
  createModifierGroup(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Param("menuId") menuId: string,
    @Param("itemId") itemId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(menuModifierGroupCreateSchema, body);
    return this.menus.createModifierGroup(
      actor,
      venueId,
      menuId,
      itemId,
      input,
      requestMeta(request),
    );
  }

  @Patch(":venueId/menus/:menuId/modifier-groups/:groupId")
  updateModifierGroup(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Param("menuId") menuId: string,
    @Param("groupId") groupId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(menuModifierGroupUpdateSchema, body);
    return this.menus.updateModifierGroup(
      actor,
      venueId,
      menuId,
      groupId,
      input,
      requestMeta(request),
    );
  }

  @Delete(":venueId/menus/:menuId/modifier-groups/:groupId")
  deleteModifierGroup(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Param("menuId") menuId: string,
    @Param("groupId") groupId: string,
    @Req() request: FastifyRequest,
  ) {
    return this.menus.deleteModifierGroup(actor, venueId, menuId, groupId, requestMeta(request));
  }

  @Post(":venueId/menus/:menuId/modifier-groups/:groupId/options")
  @HttpCode(HttpStatus.CREATED)
  createModifierOption(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Param("menuId") menuId: string,
    @Param("groupId") groupId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(menuModifierOptionCreateSchema, body);
    return this.menus.createModifierOption(
      actor,
      venueId,
      menuId,
      groupId,
      input,
      requestMeta(request),
    );
  }

  @Patch(":venueId/menus/:menuId/modifier-options/:optionId")
  updateModifierOption(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Param("menuId") menuId: string,
    @Param("optionId") optionId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(menuModifierOptionUpdateSchema, body);
    return this.menus.updateModifierOption(
      actor,
      venueId,
      menuId,
      optionId,
      input,
      requestMeta(request),
    );
  }

  @Delete(":venueId/menus/:menuId/modifier-options/:optionId")
  deleteModifierOption(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Param("menuId") menuId: string,
    @Param("optionId") optionId: string,
    @Req() request: FastifyRequest,
  ) {
    return this.menus.deleteModifierOption(actor, venueId, menuId, optionId, requestMeta(request));
  }
}
