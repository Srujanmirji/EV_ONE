import {
  type CanActivate,
  type ExecutionContext,
  Inject,
  Injectable,
  NotFoundException,
  SetMetadata,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { API_CONFIG } from "../config/config.token.js";
import type { ApiConfig } from "../config/env.js";

/** One switch per private workspace; the web app uses the same names. */
export const FEATURE_FLAGS = [
  "ACCOUNT_ENABLED",
  "ARTICLE_EDITOR_ENABLED",
  "CART_ENABLED",
  "CATALOGUE_EDITOR_ENABLED",
  "DEALERS_ENABLED",
  "DELETION_ADMIN_ENABLED",
  "ENQUIRIES_ENABLED",
  "LISTING_REVIEW_ENABLED",
  "LOCAL_SELL_ENABLED",
  "PRODUCT_ADMIN_ENABLED",
  "VERIFICATION_ADMIN_ENABLED",
] as const;
export type FeatureFlag = (typeof FEATURE_FLAGS)[number];
export type Features = Record<FeatureFlag, boolean>;

/** Unset means off in production and on elsewhere; only "true" turns on. */
export function loadFeatures(
  env: NodeJS.ProcessEnv,
  nodeEnv: string,
): Features {
  return Object.fromEntries(
    FEATURE_FLAGS.map((name) => [
      name,
      env[name] === undefined ? nodeEnv !== "production" : env[name] === "true",
    ]),
  ) as Features;
}

const FEATURE = "evone:feature";

/** Marks a controller whose routes exist only while its flag is on. */
export const Feature = (flag: FeatureFlag) => SetMetadata(FEATURE, flag);

/** Global, so it answers 404 before sign-in checks or rate limits run. */
@Injectable()
export class FeatureGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Inject(API_CONFIG) private readonly config: ApiConfig,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const flag = this.reflector.get<FeatureFlag | undefined>(
      FEATURE,
      context.getClass(),
    );
    if (flag && !this.config.features[flag]) throw new NotFoundException();
    return true;
  }
}
