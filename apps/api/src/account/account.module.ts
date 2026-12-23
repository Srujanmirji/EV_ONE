import { Module } from "@nestjs/common";
import { IdentityModule } from "../identity/identity.module.js";
import { AccountController } from "./account.controller.js";
import { AccountService } from "./account.service.js";
import { DeletionAdminController } from "./deletion-admin.controller.js";
import { DeletionAdminService } from "./deletion-admin.service.js";

@Module({
  imports: [IdentityModule],
  controllers: [AccountController, DeletionAdminController],
  providers: [AccountService, DeletionAdminService],
})
export class AccountModule {}
