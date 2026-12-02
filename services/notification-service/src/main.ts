import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { DataSource } from 'typeorm';
import { AppModule } from './app.module';
import { InternalTokenGuard } from './notifications/internal-token.guard';
import { NatsConsumer } from './notifications/nats.consumer';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const adapter = app.getHttpAdapter();
  const db = app.get(DataSource);
  const nats = app.get(NatsConsumer);
  adapter.get('/health', async (_request: unknown, response: unknown) => {
    const [postgres, consumer] = await Promise.allSettled([db.query('SELECT 1'), nats.checkConnection()]);
    const ready = postgres.status === 'fulfilled' && consumer.status === 'fulfilled';
    adapter.reply(response, {
      status: ready ? 'ok' : 'degraded',
      dependencies: { postgres: postgres.status === 'fulfilled' ? 'ok' : 'unavailable', natsConsumer: consumer.status === 'fulfilled' ? 'ok' : 'unavailable' },
    }, ready ? 200 : 503);
  });
  app.enableShutdownHooks();
  // Chặn mọi request không đến từ Gateway (thiếu/sai X-Internal-Token).
  app.useGlobalGuards(new InternalTokenGuard(app.get(ConfigService)));
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
  );
  await app.listen(process.env.PORT ?? 8085);
}

void bootstrap();
