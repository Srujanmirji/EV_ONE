import { Module } from "@nestjs/common";
import { AuthorizationService } from "./authorization.service.js";
import { PermissionGuard } from "./permission.guard.js";
import { LocalEmailService } from "./local-email.service.js";
import { WorkspaceAuthGuard } from "./workspace-auth.guard.js";
import { IdentityController } from "./identity.controller.js";
import { AuditAdminController } from "./audit-admin.controller.js";
import { AuditAdminService } from "./audit-admin.service.js";

@Module({
  controllers: [IdentityController, AuditAdminController],
  providers: [
    LocalEmailService,
    WorkspaceAuthGuard,
    PermissionGuard,
    AuthorizationService,
    AuditAdminService,
  ],
  exports: [
    LocalEmailService,
    WorkspaceAuthGuard,
    PermissionGuard,
    AuthorizationService,
  ],
})
export class IdentityModule {}
