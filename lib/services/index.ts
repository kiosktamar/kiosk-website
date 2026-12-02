import 'server-only';
import { prisma } from '@/lib/db';
import { AuthService } from './AuthService';
import { UserService } from './UserService';
import { KioskService } from './KioskService';
import { InventoryService } from './InventoryService';

export const services = {
  auth: new AuthService(prisma),
  users: new UserService(prisma),
  kiosk: new KioskService(prisma),
  inventory: new InventoryService(prisma),
  // run 5 adds: orders, stats
};
