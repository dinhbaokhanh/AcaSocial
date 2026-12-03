import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DiscussionRoom } from './entities/discussion-room.entity';
import { DiscussionRoomConfig } from './entities/discussion-room-config.entity';
import { RoomAcademicBinding } from './entities/room-academic-binding.entity';
import { RoomsController } from './rooms.controller';
import { RoomsService } from './rooms.service';

@Module({
  imports: [TypeOrmModule.forFeature([DiscussionRoom, DiscussionRoomConfig, RoomAcademicBinding])],
  controllers: [RoomsController],
  providers: [RoomsService],
  exports: [RoomsService],
})
export class RoomsModule {}
