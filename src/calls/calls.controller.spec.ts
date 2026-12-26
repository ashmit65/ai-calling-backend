import { Test, TestingModule } from '@nestjs/testing';
import { CallsController } from './calls.controller';
import { CallsService } from './calls.service';
import { ConversationOrchestrator } from '../orchestrator/orchestrator.service';
import { AuthService } from '../auth/auth.service';

describe('CallsController', () => {
  let controller: CallsController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [CallsController],
      providers: [
        { provide: AuthService, useValue: { verify: jest.fn() } },
        {
          provide: CallsService,
          useValue: {
            findAllCalls: jest.fn(),
            deleteHistory: jest.fn(),
          },
        },
        {
          provide: ConversationOrchestrator,
          useValue: {
            process: jest.fn(),
          },
        },
      ],
    }).compile();

    controller = module.get<CallsController>(CallsController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('uses verified user and client identity for reads and creates, ignoring body identity', async () => {
    const request = { user: { id: 'user-a', clientId: 'client-a' } };
    const result = { handler: 'faq', metadata: {} } as any;
    const callsService = (controller as any).callsService;
    const orchestrator = (controller as any).orchestrator;
    jest.spyOn(callsService, 'findAllCalls');
    jest.spyOn(orchestrator, 'process').mockResolvedValue(result);

    await controller.findAll(request);
    await controller.create(request, {
      phone: 'caller',
      transcript: 'hello',
      clientId: 'client-b',
    });

    expect(callsService.findAllCalls).toHaveBeenCalledWith('client-a', 'user-a');
    expect(orchestrator.process).toHaveBeenCalledWith({
      phone: 'caller',
      transcript: 'hello',
      clientId: 'client-a',
      userId: 'user-a',
    });
  });

  it('reads and deletes only the logged-in user history within the client', async () => {
    const request = { user: { id: 'user-a', clientId: 'client-a' } };
    const callsService = (controller as any).callsService;
    await controller.findAll(request);
    await controller.deleteHistory(request);
    expect(callsService.findAllCalls).toHaveBeenCalledWith('client-a', 'user-a');
    expect(callsService.deleteHistory).toHaveBeenCalledWith('client-a', 'user-a');
    expect(callsService.findAllCalls).not.toHaveBeenCalledWith('client-a', 'user-b');
    expect(callsService.deleteHistory).not.toHaveBeenCalledWith('client-a', 'user-b');
  });
});
