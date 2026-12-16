import { Module } from "@nestjs/common";
import { IdentityModule } from "../identity/identity.module.js";
import { MediaModule } from "../media/media.module.js";
import { EnquiryController } from "./enquiry.controller.js";
import { EnquiryService } from "./enquiry.service.js";
import { ListingController } from "./listing.controller.js";
import { ListingModerationController } from "./listing-moderation.controller.js";
import { ListingModerationService } from "./listing-moderation.service.js";
import { ListingService } from "./listing.service.js";
import { ProductAdminController } from "./product-admin.controller.js";
import { ProductAdminService } from "./product-admin.service.js";
import { PublicListingController } from "./public-listing.controller.js";
import { PublicListingRepository } from "./public-listing.repository.js";

@Module({
  imports: [IdentityModule, MediaModule],
  controllers: [
    PublicListingController,
    ListingController,
    ListingModerationController,
    EnquiryController,
    ProductAdminController,
  ],
  providers: [
    EnquiryService,
    ListingModerationService,
    ProductAdminService,
    PublicListingRepository,
    ListingService,
  ],
})
export class MarketplaceModule {}
