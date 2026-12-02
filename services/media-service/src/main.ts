import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { DataSource } from 'typeorm';
import { AppModule } from './app.module';
import { InternalTokenGuard } from './media/internal-token.guard';
import { VirusScannerService } from './media/virus-scanner.service';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const adapter = app.getHttpAdapter();
  const db = app.get(DataSource);
  const scanner = app.get(VirusScannerService);
  adapter.get('/health', async (_request: unknown, response: unknown) => {
    const [postgres, clamav] = await Promise.allSettled([db.query('SELECT 1'), scanner.scan(Buffer.from('AcaSocial readiness check'))]);
    const ready = postgres.status === 'fulfilled' && clamav.status === 'fulfilled';
    adapter.reply(response, {
      status: ready ? 'ok' : 'degraded',
      dependencies: { postgres: postgres.status === 'fulfilled' ? 'ok' : 'unavailable', clamav: clamav.status === 'fulfilled' ? 'ok' : 'unavailable' },
    }, ready ? 200 : 503);
  });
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

  const config = new DocumentBuilder()
    .setTitle('Media Service API')
    .setDescription(
      'Quản lý file media: upload, lấy thông tin và xóa ảnh, tài liệu, code lên Cloudinary.',
    )
    .setVersion('1.0')
    .addApiKey(
      { type: 'apiKey', in: 'header', name: 'x-user-id' },
      'x-user-id',
    )
    .addApiKey(
      { type: 'apiKey', in: 'header', name: 'x-user-role' },
      'x-user-role',
    )
    .build();

  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('docs', app, document, {
    swaggerOptions: { persistAuthorization: true },
  });

  await app.listen(process.env.PORT ?? 8082);
}
bootstrap();
