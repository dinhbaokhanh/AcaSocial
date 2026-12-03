import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from './auth/auth.module';
import { RedisModule } from './common/redis.module';
import { UsersModule } from './users/users.module';
import { ENTITIES, MIGRATIONS } from './database/typeorm.options';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),

    // Kết nối PostgreSQL. Lược đồ do migration quản lý theo ERD;
    // synchronize chỉ bật khi đặt DB_SYNCHRONIZE=true lúc thử nghiệm cục bộ.
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'postgres',
        host: config.get<string>('DB_HOST'),
        port: config.get<number>('DB_PORT'),
        username: config.get<string>('DB_USERNAME'),
        password: config.get<string>('DB_PASSWORD'),
        database: config.get<string>('DB_NAME'),
        uuidExtension: 'pgcrypto',
        entities: ENTITIES,
        migrations: MIGRATIONS,
        migrationsRun: true,
        synchronize:
          config.get<string>('NODE_ENV') !== 'production' &&
          config.get<string>('DB_SYNCHRONIZE', 'false') === 'true',
        logging: false,
      }),
    }),

    // Global module — cung cấp REDIS_CLIENT cho toàn bộ ứng dụng, không cần import lại
    RedisModule,

    AuthModule, // Đăng ký, đăng nhập, OTP, JWT
    UsersModule, // Quản lý thông tin cá nhân người dùng
  ],
})
export class AppModule {}
