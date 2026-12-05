import { Module } from '@nestjs/common';
import { PageModule } from '../page/page.module';
import { HtmlPageController } from './html-page.controller';
import { HtmlPageService } from './html-page.service';

@Module({
  imports: [PageModule],
  controllers: [HtmlPageController],
  providers: [HtmlPageService],
  exports: [HtmlPageService],
})
export class HtmlPageModule {}
