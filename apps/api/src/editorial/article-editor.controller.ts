import { Feature } from "../common/features.js";
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import type { Request } from "express";
import {
  ArticleAdminQuery,
  ArticleCreate,
  ArticleParams,
  ArticleReview,
  ArticleSave,
  ArticleSubmit,
  ArticleSubmitRequest,
  ArticleUnpublish,
} from "@evone/contracts";
import { RateLimit } from "../common/rate-limit.js";
import { requestIdOf } from "../common/request-id.js";
import { parseRequest } from "../common/validation.js";
import { WorkspaceAuthGuard } from "../identity/workspace-auth.guard.js";
import { ArticleEditorService } from "./article-editor.service.js";

@Feature("ARTICLE_EDITOR_ENABLED")
@Controller("admin/articles")
@UseGuards(WorkspaceAuthGuard)
export class ArticleEditorController {
  constructor(private readonly editor: ArticleEditorService) {}

  @RateLimit("staff")
  @Get()
  list(@Req() req: Request, @Query() query: unknown) {
    return this.editor.run(req.authenticatedActor!, requestIdOf(req), {
      kind: "list",
      ...parseRequest(ArticleAdminQuery, query),
    });
  }
  @RateLimit("staff")
  @Post()
  @HttpCode(200)
  create(@Req() req: Request, @Body() body: unknown) {
    return this.editor.run(req.authenticatedActor!, requestIdOf(req), {
      kind: "create",
      ...parseRequest(ArticleCreate, body),
    });
  }
  @RateLimit("staff")
  @Get(":id")
  get(@Req() req: Request, @Param() params: unknown) {
    return this.editor.run(req.authenticatedActor!, requestIdOf(req), {
      kind: "get",
      ...parseRequest(ArticleParams, params),
    });
  }
  @RateLimit("staff")
  @Patch(":id")
  save(@Req() req: Request, @Param() params: unknown, @Body() body: unknown) {
    return this.editor.run(req.authenticatedActor!, requestIdOf(req), {
      kind: "save",
      ...parseRequest(ArticleParams, params),
      ...parseRequest(ArticleSave, body),
    });
  }
  @RateLimit("staff")
  @Post(":id/submit")
  @HttpCode(200)
  submit(@Req() req: Request, @Param() params: unknown, @Body() body: unknown) {
    return this.editor.run(req.authenticatedActor!, requestIdOf(req), {
      kind: "submit",
      ...parseRequest(ArticleParams, params),
      ...parseRequest(ArticleSubmitRequest, body),
    });
  }
  @RateLimit("staff")
  @Post(":id/review")
  @HttpCode(200)
  review(@Req() req: Request, @Param() params: unknown, @Body() body: unknown) {
    return this.editor.run(req.authenticatedActor!, requestIdOf(req), {
      kind: "review",
      ...parseRequest(ArticleParams, params),
      ...parseRequest(ArticleReview, body),
    });
  }
  @RateLimit("staff")
  @Post(":id/unpublish")
  @HttpCode(200)
  unpublish(
    @Req() req: Request,
    @Param() params: unknown,
    @Body() body: unknown,
  ) {
    return this.editor.run(req.authenticatedActor!, requestIdOf(req), {
      kind: "unpublish",
      ...parseRequest(ArticleParams, params),
      ...parseRequest(ArticleUnpublish, body),
    });
  }
  @RateLimit("articleDiscard")
  @Post(":id/discard-correction")
  @HttpCode(200)
  discard(
    @Req() req: Request,
    @Param() params: unknown,
    @Body() body: unknown,
  ) {
    return this.editor.run(req.authenticatedActor!, requestIdOf(req), {
      kind: "discard",
      ...parseRequest(ArticleParams, params),
      ...parseRequest(ArticleSubmit, body),
    });
  }
}
