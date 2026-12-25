import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TTS_PROVIDER_TOKEN } from './tts.interface';
import { ElevenLabsProvider } from './providers/elevenlabs.provider';
import { TtsService } from './tts.service';
import { TtsController } from './tts.controller';
import { BrowserTtsProvider } from './providers/browser.provider';

@Module({
  imports: [ConfigModule],
  controllers: [TtsController],
  providers: [
    ElevenLabsProvider,
    BrowserTtsProvider,
    TtsService,
    {
      provide: TTS_PROVIDER_TOKEN,
      useFactory: (
        configService: ConfigService,
        elevenLabsProvider: ElevenLabsProvider,
        browserProvider: BrowserTtsProvider,
      ) => {
        const provider = configService
          .get<string>('TTS_PROVIDER', 'browser')
          .toLowerCase();
        if (provider === 'elevenlabs') {
          return elevenLabsProvider;
        }
        if (provider === 'browser') return browserProvider;
        // Add future provider logic here, e.g.:
        // if (provider === 'kokoro') return kokoroProvider;
        throw new Error(`Unsupported TTS provider: "${provider}" configured.`);
      },
      inject: [ConfigService, ElevenLabsProvider, BrowserTtsProvider],
    },
  ],
  exports: [TtsService],
})
export class TtsModule {}
