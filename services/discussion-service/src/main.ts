import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { DataSource } from 'typeorm';
import { AppModule } from './app.module';
import { InternalTokenGuard } from './common/guards/internal-token.guard';
import { NatsPublisher } from './common/nats/nats.publisher';

async function checkAi(url: string, path: string, checkModel = false) {
  const response = await fetch(new URL(path, url), { signal: AbortSignal.timeout(1200) });
  if (!response.ok || (checkModel && (await response.json()).status !== 'ok')) throw new Error('AI is not ready');
  if (!checkModel) await response.body?.cancel();
}

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const adapter = app.getHttpAdapter();
  const db = app.get(DataSource);
  const env = app.get(ConfigService);
  const nats = app.get(NatsPublisher);
  adapter.get('/health', async (_request: unknown, response: unknown) => {
    const aiUrl = env.get<string>('AI_SERVICE_URL', 'http://localhost:8087');
    const externalModerationUrl = env.get<string>('STEP7_MODERATION_URL', '').trim();
    const localModerationEnabled = env.get<string>('STEP7_ENABLED', '').trim().toLowerCase() === 'true';
    const moderationCheck = externalModerationUrl
      ? checkAi(externalModerationUrl, '/api/v1/health')
      : localModerationEnabled
        ? checkAi(aiUrl, '/internal/ai/moderate/health', true)
        : Promise.resolve();
    const [postgres, broker, ai, moderation] = await Promise.allSettled([
      db.query('SELECT 1'), nats.checkConnection(), checkAi(aiUrl, '/health', true),
      moderationCheck,
    ]);
    const dependency = (result: PromiseSettledResult<unknown>) => result.status === 'fulfilled' ? 'ok' : 'unavailable';
    const ready = [postgres, broker, ai, moderation].every((result) => result.status === 'fulfilled');
    adapter.reply(response, {
      status: ready ? 'ok' : 'degraded',
      dependencies: {
        postgres: dependency(postgres),
        nats: dependency(broker),
        ai: dependency(ai),
        step7: externalModerationUrl || localModerationEnabled ? dependency(moderation) : 'not_configured',
      },
    }, ready ? 200 : 503);
  });
  app.enableShutdownHooks();
  // Chặn mọi request không đến từ Gateway hoặc service nội bộ (thiếu/sai X-Internal-Token).
  app.useGlobalGuards(new InternalTokenGuard(app.get(ConfigService)));

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  // CORS không cần thiết ở đây vì service này chỉ nhận traffic từ API Gateway.
  // CORS cho client bên ngoài đã được Gateway xử lý (CORSProvider middleware).

  await app.listen(process.env.PORT ?? 8084);
}
bootstrap();
