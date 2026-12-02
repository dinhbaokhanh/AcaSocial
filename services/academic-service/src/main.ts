import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DataSource } from 'typeorm';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const adapter = app.getHttpAdapter();
  const db = app.get(DataSource);
  adapter.get('/health', async (_request: unknown, response: unknown) => {
    const ready = await db.query('SELECT 1').then(() => true, () => false);
    adapter.reply(response, { status: ready ? 'ok' : 'degraded', dependencies: { postgres: ready ? 'ok' : 'unavailable' } }, ready ? 200 : 503);
  });
  app.enableShutdownHooks();
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
  );
  await app.listen(process.env.PORT ?? 8086);
}
bootstrap();
