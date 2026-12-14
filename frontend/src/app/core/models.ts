export type Role = 'admin' | 'player' | string;

export interface User {
  id: number;
  email: string;
  name: string;
  role: Role;
  level?: string | null;
  is_active?: boolean;
}

export interface AuthResponse {
  token: string;
  user: User;
}
