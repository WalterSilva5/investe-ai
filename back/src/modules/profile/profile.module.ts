import { Module } from '@nestjs/common';
import { ProfileController } from './profile.controller';
import { OnboardingController } from './onboarding.controller';
import { ProfileService } from './profile.service';

@Module({
  controllers: [ProfileController, OnboardingController],
  providers: [ProfileService],
  exports: [ProfileService],
})
export class ProfileModule {}
