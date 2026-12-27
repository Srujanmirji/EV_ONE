import { Module } from "@nestjs/common";
import { IdentityModule } from "../identity/identity.module.js";
import { MediaModule } from "../media/media.module.js";
import { CartController } from "./cart.controller.js";
import { CartService } from "./cart.service.js";
import { DealerController } from "./dealer.controller.js";
import { DealerService } from "./dealer.service.js";
import { EnquiryController } from "./enquiry.controller.js";
import { EnquiryService } from "./enquiry.service.js";
import { ListingController } from "./listing.controller.js";
import { ListingModerationController } from "./listing-moderation.controller.js";
import { ListingModerationService } from "./listing-moderation.service.js";
import {
  ListingReportAdminController,
  ListingReportController,
} from "./listing-report.controller.js";
import { ListingReportService } from "./listing-report.service.js";
import { ListingService } from "./listing.service.js";
import { ProductAdminController } from "./product-admin.controller.js";
import { ProductAdminService } from "./product-admin.service.js";
import { PublicProductController } from "./public-product.controller.js";
import { PublicProductRepository } from "./public-product.repository.js";
import { PublicListingController } from "./public-listing.controller.js";
import { PublicListingRepository } from "./public-listing.repository.js";
import { VerificationAdminController } from "./verification-admin.controller.js";
import { VerificationAdminService } from "./verification-admin.service.js";

@Module({
  imports: [IdentityModule, MediaModule],
  controllers: [
    PublicListingController,
    ListingController,
    ListingModerationController,
    ListingReportController,
    ListingReportAdminController,
    CartController,
    EnquiryController,
    DealerController,
    ProductAdminController,
    PublicProductController,
    VerificationAdminController,
  ],
  providers: [
    CartService,
    DealerService,
    EnquiryService,
    ListingModerationService,
    ListingReportService,
    ProductAdminService,
    PublicProductRepository,
    PublicListingRepository,
    ListingService,
    VerificationAdminService,
  ],
})
export class MarketplaceModule {}
