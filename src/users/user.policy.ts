import { Policy } from '@nestjs/authorization';
import type { User } from './user.js';

@Policy()
export class UserPolicy {
  list(actor: User | null): boolean {
    return actor?.role === 'admin';
  }

  create(actor: User | null): boolean {
    return actor?.role === 'admin';
  }

  read(actor: User, target: User): boolean {
    return actor.role === 'admin' || actor.id === target.id;
  }

  update(actor: User, target: User): boolean {
    return actor.role === 'admin' || actor.id === target.id;
  }

  manageAdminFields(actor: User): boolean {
    return actor.role === 'admin';
  }

  delete(actor: User, target: User): boolean {
    return actor.role === 'admin' && actor.id !== target.id;
  }
}
