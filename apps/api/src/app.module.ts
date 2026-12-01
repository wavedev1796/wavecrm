import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { AuthModule } from "./modules/auth/auth.module";
import { CompaniesModule } from "./modules/companies/companies.module";
import { CompanyImportModule } from "./modules/company-import/company-import.module";
import { ContactImportModule } from "./modules/contact-import/contact-import.module";
import { ContactsModule } from "./modules/contacts/contacts.module";
import { HealthModule } from "./modules/health/health.module";
import { PrismaModule } from "./modules/prisma/prisma.module";
import { PipelineModule } from "./modules/pipeline/pipeline.module";
import { UsersModule } from "./modules/users/users.module";
import { ActivitiesModule } from "./modules/activities/activities.module";
import { TimelineModule } from "./modules/timeline/timeline.module";
import { NotesModule } from "./modules/notes/notes.module";
import { BillingModule } from "./modules/billing/billing.module";
import { SettingsModule } from "./modules/settings/settings.module";
import { AnalyticsModule } from "./modules/analytics/analytics.module";

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ["../../.env", ".env"],
    }),
    PrismaModule,
    AuthModule,
    HealthModule,
    UsersModule,
    ContactsModule,
    CompaniesModule,
    ContactImportModule,
    CompanyImportModule,
    PipelineModule,
    ActivitiesModule,
    TimelineModule,
    NotesModule,
    BillingModule,
    SettingsModule,
    AnalyticsModule,
  ],
})
export class AppModule {}
