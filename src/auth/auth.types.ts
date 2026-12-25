export interface AuthUser {
  id: string;
  email: string;
  name?: string | null;
  role: string;
  clientId?: string | null;
}

export interface JwtPayload extends AuthUser {
  iat?: number;
  exp?: number;
}
