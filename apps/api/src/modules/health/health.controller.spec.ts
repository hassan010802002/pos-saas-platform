import { Test } from '@nestjs/testing';
import { HealthController } from './health.controller';

describe('HealthController', () => {
  it('returns service health and timestamp', async () => {
    const module = await Test.createTestingModule({
      controllers: [HealthController],
    }).compile();
    const controller = module.get(HealthController);
    const result = controller.check();
    expect(result.status).toBe('ok');
    expect(result.service).toBe('pos-api');
    expect(Number.isNaN(Date.parse(result.timestamp))).toBe(false);
  });
});
