import { Module } from "@nestjs/common";
import { AuthorizationService } from "./authorization.service.js";
import { PermissionGuard } from "./permission.guard.js";
import { ClerkGuard } from "./clerk.guard.js";
import { LocalEmailService } from "./local-email.service.js";
import { WorkspaceAuthGuard } from "./workspace-auth.guard.js";
import { IdentityController } from "./identity.controller.js";

@Module({
  controllers: [IdentityController],
  providers: [
    ClerkGuard,
    LocalEmailService,
    WorkspaceAuthGuard,
    PermissionGuard,
    AuthorizationService,
  ],
  exports: [
    ClerkGuard,
    LocalEmailService,
    WorkspaceAuthGuard,
    PermissionGuard,
    AuthorizationService,
  ],
})
export class IdentityModule {}
