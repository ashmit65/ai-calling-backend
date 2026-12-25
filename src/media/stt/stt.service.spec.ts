import { BadRequestException } from '@nestjs/common';
import { SttService } from './stt.service';

describe('SttService audio validation', () => {
  const provider = { transcribe: jest.fn() };
  const service = new SttService(provider);

  it('rejects empty, oversized, and unsupported audio', async () => {
    await expect(service.transcribe(Buffer.alloc(0), 'audio/webm')).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.transcribe(Buffer.alloc(25 * 1024 * 1024 + 1), 'audio/webm')).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.transcribe(Buffer.from('audio'), 'audio/aac')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('normalizes browser codec parameters before provider dispatch', async () => {
    provider.transcribe.mockResolvedValue({ transcript: 'hello', metadata: { provider: 'test' } });
    await service.transcribe(Buffer.from('audio'), 'audio/webm;codecs=opus');
    expect(provider.transcribe).toHaveBeenCalledWith(Buffer.from('audio'), 'audio/webm');
  });
});
