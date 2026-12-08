import { Module } from '@nestjs/common'
import { ConfigModule, ConfigService } from '@nestjs/config'
import { TypeOrmModule } from '@nestjs/typeorm'
import { AcademicController } from './academic.controller'
import { AcademicService } from './academic.service'
import { InternalTokenGuard } from './access'
import { Course, CourseTopic, Major, MajorCourse, Topic } from './entities'

const ENTITIES = [Major, Course, MajorCourse, Topic, CourseTopic]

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
        database: config.get<string>('DB_NAME', 'academic_db'),
        uuidExtension: 'pgcrypto',
        entities: ENTITIES,
        synchronize: true,
      }),
    }),
    TypeOrmModule.forFeature(ENTITIES),
  ],
  controllers: [AcademicController],
  providers: [AcademicService, InternalTokenGuard],
})
export class AppModule {}
