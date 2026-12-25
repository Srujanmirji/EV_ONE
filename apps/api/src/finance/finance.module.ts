import { Module } from "@nestjs/common";
import { IdentityModule } from "../identity/identity.module.js";
import { AdminFinanceController } from "./admin-finance.controller.js";
import { AdminFinanceService } from "./admin-finance.service.js";
import {
  FinanceLeadController,
  FinancePublicController,
} from "./finance.controller.js";
import { FinanceService } from "./finance.service.js";

@Module({
  imports: [IdentityModule],
  controllers: [
    FinancePublicController,
    FinanceLeadController,
    AdminFinanceController,
  ],
  providers: [FinanceService, AdminFinanceService],
})
export class FinanceModule {}
