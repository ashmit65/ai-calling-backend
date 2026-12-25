import { Injectable, NotImplementedException } from '@nestjs/common';
import { ITtsProvider, TtsResponse } from '../tts.interface';

@Injectable()
export class BrowserTtsProvider implements ITtsProvider {
  synthesize(): Promise<TtsResponse> {
    throw new NotImplementedException('Browser speech synthesis is handled by the client.');
  }
}
