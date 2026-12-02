import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import type Redis from 'ioredis';
import { DataSource } from 'typeorm';
import { AppModule } from './app.module';
import { InternalTokenGuard } from './common/internal-token.guard';
import { REDIS_CLIENT } from './common/redis.provider';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const adapter = app.getHttpAdapter();
  const db = app.get(DataSource);
  const redis = app.get<Redis>(REDIS_CLIENT);
  const env = app.get(ConfigService);
  adapter.get('/health', async (_request: unknown, response: unknown) => {
    const [postgres, cache] = await Promise.allSettled([
      db.query('SELECT 1'),
      redis.status === 'ready' ? redis.ping() : Promise.reject(new Error('Redis is unavailable')),
    ]);
    const mailConfigured = ['MAIL_HOST', 'MAIL_PORT', 'MAIL_USER', 'MAIL_PASS', 'MAIL_FROM'].every((key) => env.get(key));
    const ready = postgres.status === 'fulfilled' && cache.status === 'fulfilled' && mailConfigured;
    adapter.reply(response, {
      status: ready ? 'ok' : 'degraded',
      dependencies: { postgres: postgres.status === 'fulfilled' ? 'ok' : 'unavailable', redis: cache.status === 'fulfilled' ? 'ok' : 'unavailable', smtp: mailConfigured ? 'configured' : 'not_configured' },
    }, ready ? 200 : 503);
  });

  // Chặn mọi request không đến từ Gateway (thiếu hoặc sai X-Internal-Token).
  // Phải đăng ký trước ValidationPipe để guard chạy trước khi parse body.
  app.useGlobalGuards(new InternalTokenGuard());

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  // CORS không cần thiết ở đây vì service này chỉ nhận traffic từ API Gateway.
  // CORS cho client bên ngoài đã được Gateway xử lý (CORSProvider middleware).

  // Swagger UI chỉ bật ở môi trường non-production.
  // Production không cần expose API docs — giảm attack surface.
  if (process.env.NODE_ENV !== 'production') {
    const config = new DocumentBuilder()
      .setTitle('Identity Service API')
      .setDescription(
        'Quản lý xác thực người dùng: đăng ký, đăng nhập, OTP, JWT và thông tin cá nhân.',
      )
      .setVersion('1.0')
      .addBearerAuth(
        { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
        'access-token',
      )
      .build();

    const document = SwaggerModule.createDocument(app, config);
    SwaggerModule.setup('docs', app, document, {
      swaggerOptions: { persistAuthorization: true },
    });
  }

  await app.listen(process.env.PORT ?? 8081);
}
bootstrap();
