export interface AuthenticatedActor {
  readonly subject: string;
  readonly issuer: string;
}

declare module "express" {
  interface Request {
    authenticatedActor?: AuthenticatedActor;
  }
}
