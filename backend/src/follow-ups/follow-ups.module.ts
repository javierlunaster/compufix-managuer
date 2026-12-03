import { Module } from "@nestjs/common";
import { FollowUpsService } from "./follow-ups.service";

@Module({
  providers: [FollowUpsService],
})
export class FollowUpsModule {}
