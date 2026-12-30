// lib/services/AccountService.ts — abstract base class of the services that work on the Users table.

import type { Role, UserDTO } from '@/lib/contracts/api';
import { BaseService } from './BaseService';

export interface UserRow {
  user_id: number;
  phone: string;
  full_name: string;
  role: string;
}

/** BaseService -> AccountService -> AuthService / UserService. */
export abstract class AccountService extends BaseService {
  /** Maps a Users row to the object sent to the client; never exposes the password hash. */
  protected toUserDTO(user: UserRow): UserDTO {
    return {
      id: user.user_id,
      phone: user.phone,
      fullName: user.full_name,
      role: user.role as Role,
    };
  }
}
