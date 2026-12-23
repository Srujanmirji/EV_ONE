import { Module } from "@nestjs/common";
import { IdentityModule } from "../identity/identity.module.js";
import { ArticleEditorController } from "./article-editor.controller.js";
import { ArticleEditorService } from "./article-editor.service.js";
import { PublicArticleController } from "./public-article.controller.js";

@Module({
  imports: [IdentityModule],
  controllers: [PublicArticleController, ArticleEditorController],
  providers: [ArticleEditorService],
})
export class EditorialModule {}
