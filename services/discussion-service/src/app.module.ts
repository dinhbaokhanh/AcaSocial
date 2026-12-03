import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DiscussionsModule } from './discussions/discussions.module';
import { CommentsModule } from './comments/comments.module';
import { VotesModule } from './votes/votes.module';
import { TagsModule } from './tags/tags.module';
import { EventsModule } from './events/events.module';
import { ContentModule } from './common/content.module';
import { RoomsModule } from './rooms/rooms.module';
import { ModerationModule } from './moderation/moderation.module';
import { ENTITIES, MIGRATIONS } from './database/typeorm.options';
import { moderationConfig } from './config/moderation.config';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, load: [moderationConfig] }),

    // Kết nối PostgreSQL — discussion_db riêng biệt với identity_db.
    // Lược đồ do migration quản lý (bám sát ERD); synchronize chỉ bật khi đặt DB_SYNCHRONIZE=true lúc phát triển.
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
        synchronize:
          config.get<string>('NODE_ENV') !== 'production' &&
          config.get<string>('DB_SYNCHRONIZE', 'false') === 'true',
        migrationsRun: true,
        logging: false,
      }),
    }),

    ContentModule,
    DiscussionsModule,
    CommentsModule,
    VotesModule,
    TagsModule,
    EventsModule,
    RoomsModule,
    ModerationModule,
  ],
})
export class AppModule {}
