import { Feature } from "../common/features.js";
import {
  Body,
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Query,
  Req,
  UseGuards,
  HttpCode,
} from "@nestjs/common";
import type { Request } from "express";
import {
  CatalogueDraftCreate,
  CatalogueDraftSave,
  CatalogueDraftSubmit,
  CatalogueDraftReview,
  CatalogueDraftParams,
  CatalogueDraftQuery,
} from "@evone/contracts";
import { WorkspaceAuthGuard } from "../identity/workspace-auth.guard.js";
import { parseRequest } from "../common/validation.js";
import { RateLimit } from "../common/rate-limit.js";
import { requestIdOf } from "../common/request-id.js";
import { CatalogueEditorService } from "./catalogue-editor.service.js";

@Feature("CATALOGUE_EDITOR_ENABLED")
@Controller("admin/catalogue/drafts")
@UseGuards(WorkspaceAuthGuard)
export class CatalogueEditorController {
  constructor(private readonly editor: CatalogueEditorService) {}
  @RateLimit("staff")
  @Get()
  list(@Req() req: Request, @Query() query: unknown) {
    return this.editor.run(req.authenticatedActor!, requestIdOf(req), {
      kind: "list",
      ...parseRequest(CatalogueDraftQuery, query),
    });
  }
  @RateLimit("staff")
  @Post()
  @HttpCode(200)
  create(@Req() req: Request, @Body() body: unknown) {
    // Without `change` only the new-entry shape applies, which keeps its
    // errors per field instead of one "no shape matched".
    const schema =
      typeof body === "object" && body !== null && "change" in body
        ? CatalogueDraftCreate
        : CatalogueDraftCreate.options[0];
    return this.editor.run(req.authenticatedActor!, requestIdOf(req), {
      kind: "create",
      ...parseRequest(schema, body),
    });
  }
  @RateLimit("staff")
  @Get(":id")
  get(@Req() req: Request, @Param() params: unknown) {
    return this.editor.run(req.authenticatedActor!, requestIdOf(req), {
      kind: "get",
      ...parseRequest(CatalogueDraftParams, params),
    });
  }
  @RateLimit("staff")
  @Patch(":id")
  save(@Req() req: Request, @Param() params: unknown, @Body() body: unknown) {
    return this.editor.run(req.authenticatedActor!, requestIdOf(req), {
      kind: "save",
      ...parseRequest(CatalogueDraftParams, params),
      ...parseRequest(CatalogueDraftSave, body),
    });
  }
  @RateLimit("staff")
  @Post(":id/submit")
  @HttpCode(200)
  submit(@Req() req: Request, @Param() params: unknown, @Body() body: unknown) {
    return this.editor.run(req.authenticatedActor!, requestIdOf(req), {
      kind: "submit",
      ...parseRequest(CatalogueDraftParams, params),
      ...parseRequest(CatalogueDraftSubmit, body),
    });
  }
  @RateLimit("staff")
  @Post(":id/review")
  @HttpCode(200)
  review(@Req() req: Request, @Param() params: unknown, @Body() body: unknown) {
    return this.editor.run(req.authenticatedActor!, requestIdOf(req), {
      kind: "review",
      ...parseRequest(CatalogueDraftParams, params),
      ...parseRequest(CatalogueDraftReview, body),
    });
  }
}
