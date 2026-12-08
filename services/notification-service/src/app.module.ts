import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { InboxEvent } from './notifications/entities/inbox-event.entity';
import { Notification } from './notifications/entities/notification.entity';
import { NotificationsModule } from './notifications/notifications.module';
import { DropReportNotifications1792600000000 } from './database/migrations/1792600000000-drop-report-notifications.migration';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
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
        entities: [Notification, InboxEvent],
        synchronize: true,
        migrations: [DropReportNotifications1792600000000],
        migrationsRun: true,
        logging: false,
      }),
    }),
    NotificationsModule,
  ],
})
export class AppModule {}