import type { UserRole } from "../auth/auth.interface";

export interface ICreateEvent {
  title: string;
  description: string;
  category: string;
  date: string;
  location: string;
  total_seats: number;
  price: number;
}

export type EventUser = { id: number; role: UserRole };
