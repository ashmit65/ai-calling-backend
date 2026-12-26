import { Test, TestingModule } from '@nestjs/testing';
import { CallsService } from './calls.service';
import { PrismaService } from '../prisma/prisma.service';

describe('CallsService', () => {
  let service: CallsService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CallsService,
        {
          provide: PrismaService,
          useValue: {
            call: {
              create: jest.fn(),
              update: jest.fn(),
              findUnique: jest.fn(),
              findMany: jest.fn(),
            deleteMany: jest.fn(),
            },
          },
        },
      ],
    }).compile();

    service = module.get<CallsService>(CallsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('User A cannot load User B chats in the same client', async () => {
    await service.findAllCalls('client-a', 'user-a');
    const prisma = (service as any).prisma;
    expect(prisma.call.findMany).toHaveBeenCalledWith({
      where: { clientId: 'client-a', userId: 'user-a' },
      orderBy: { createdAt: 'asc' },
    });
    expect(prisma.call.findMany).not.toHaveBeenCalledWith(expect.objectContaining({ where: { clientId: 'client-a', userId: 'user-b' } }));
  });

  it('User A cannot delete User B chats in the same client', async () => {
    await service.deleteHistory('client-a', 'user-a');
    const prisma = (service as any).prisma;
    expect(prisma.call.deleteMany).toHaveBeenCalledWith({ where: { clientId: 'client-a', userId: 'user-a' } });
    expect(prisma.call.deleteMany).not.toHaveBeenCalledWith({ where: { clientId: 'client-a', userId: 'user-b' } });
  });
});
