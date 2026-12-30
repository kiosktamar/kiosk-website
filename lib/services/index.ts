import 'server-only';
import { prisma } from '@/lib/db';
import { AuthService } from './AuthService';
import { UserService } from './UserService';
import { KioskService } from './KioskService';
import { CategoryService } from './CategoryService';
import { InventoryService } from './InventoryService';
import { OrderService } from './OrderService';
import { StatsService } from './StatsService';
import { MenuDraftService } from './MenuDraftService';

const kioskService = new KioskService(prisma);

export const services = {
  auth: new AuthService(prisma),
  users: new UserService(prisma),
  kiosk: kioskService,
  categories: new CategoryService(prisma),
  inventory: new InventoryService(prisma),
  orders: new OrderService(prisma, kioskService),
  stats: new StatsService(prisma),
  menuDrafts: new MenuDraftService(prisma),
};
