import { Module } from "@nestjs/common";
import { MailerModule } from "../mailer/mailer.module";
import { PipelineController } from "./pipeline.controller";
import { PipelineService } from "./pipeline.service";
@Module({ imports: [MailerModule], controllers: [PipelineController], providers: [PipelineService] })
export class PipelineModule {}
