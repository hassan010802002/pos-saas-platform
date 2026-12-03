import { Controller, Get } from '@nestjs/common';
import { Public } from '../../auth/public.decorator';

@Public()
@Controller({ path: 'health', version: '1' })
export class HealthController {
  @Get()
  check() {
    return {
      status: 'ok',
      service: 'pos-api',
      timestamp: new Date().toISOString(),
    };
  }
}
