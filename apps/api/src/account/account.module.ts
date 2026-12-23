import { Module } from "@nestjs/common";
import { IdentityModule } from "../identity/identity.module.js";
import { AccountController } from "./account.controller.js";
import { AccountService } from "./account.service.js";

@Module({
  imports: [IdentityModule],
  controllers: [AccountController],
  providers: [AccountService],
})
export class AccountModule {}
