export type UserRole = "attendee" | "organizer";

export interface ISignup {
  name: string;
  email: string;
  password: string;
  role: UserRole;
}

export type ILogin = Pick<ISignup, "email" | "password">;
