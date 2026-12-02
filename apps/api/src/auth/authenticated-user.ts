export interface AuthenticatedUser {
  id: string;
  email: string | null;
  sessionId: string | null;
}
