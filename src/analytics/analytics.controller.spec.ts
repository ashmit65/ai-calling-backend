import { Test, TestingModule } from '@nestjs/testing';
import { AnalyticsController } from './analytics.controller';
import { AnalyticsService } from './analytics.service';
import { AuthService } from '../auth/auth.service';

describe('AnalyticsController', () => {
  let controller: AnalyticsController;
  const analyticsService = { getSummary: jest.fn() };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AnalyticsController],
      providers: [
        { provide: AnalyticsService, useValue: analyticsService },
        { provide: AuthService, useValue: { verify: jest.fn() } },
      ],
    }).compile();
    controller = module.get<AnalyticsController>(AnalyticsController);
    analyticsService.getSummary.mockClear();
  });

  it('uses the verified clientId for analytics reads', () => {
    controller.getSummary({ user: { clientId: 'client-a' } });
    expect(analyticsService.getSummary).toHaveBeenCalledWith('client-a');
  });
});
