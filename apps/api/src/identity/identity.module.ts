import { Module } from "@nestjs/common";
import { AuthorizationService } from "./authorization.service.js";
import { PermissionGuard } from "./permission.guard.js";
import { LocalEmailService } from "./local-email.service.js";
import { WorkspaceAuthGuard } from "./workspace-auth.guard.js";
import { IdentityController } from "./identity.controller.js";

@Module({
  controllers: [IdentityController],
  providers: [
    LocalEmailService,
    WorkspaceAuthGuard,
    PermissionGuard,
    AuthorizationService,
  ],
  exports: [
    LocalEmailService,
    WorkspaceAuthGuard,
    PermissionGuard,
    AuthorizationService,
  ],
})
export class IdentityModule {}
