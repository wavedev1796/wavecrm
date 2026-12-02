import { Body, Controller, Get, Param, Put, Query, StreamableFile } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { CurrentUser } from "../auth/auth.decorators";
import type { JwtPayload } from "../auth/auth.service";
import {
  AnalyticsQueryDto,
  GoalQueryDto,
  ReportQueryDto,
  UpsertGoalDto,
} from "./analytics.dto";
import { AnalyticsService } from "./analytics.service";
import { reportCsv } from "./report-csv";

@ApiTags("analytics")
@ApiBearerAuth()
@Controller("analytics")
export class AnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  @Get("summary") summary(
    @Query() query: AnalyticsQueryDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.analytics.summary(query, user);
  }
  @Get("funnel") funnel(
    @Query() query: AnalyticsQueryDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.analytics.funnel(query, user);
  }
  @Get("losses") losses(
    @Query() query: AnalyticsQueryDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.analytics.losses(query, user);
  }
  @Get("by-owner") byOwner(
    @Query() query: AnalyticsQueryDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.analytics.byOwner(query, user);
  }
  @Get("goals") goals(
    @Query() query: GoalQueryDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.analytics.goals(query, user);
  }
  @Put("goals") upsertGoal(
    @Body() dto: UpsertGoalDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.analytics.upsertGoal(dto, user);
  }
  @Get("reports/:type") report(
    @Param("type") type: string,
    @Query() query: ReportQueryDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.analytics.report(type, query, user);
  }
  @Get("reports/:type/export.csv") async exportCsv(
    @Param("type") type: string,
    @Query() query: ReportQueryDto,
    @CurrentUser() user: JwtPayload,
  ) {
    const report = await this.analytics.report(type, query, user);
    return new StreamableFile(Buffer.from(reportCsv(report), "utf8"), {
      type: "text/csv; charset=utf-8",
      disposition: `attachment; filename="wave-crm-${report.type}-${query.from}-a-${query.to}.csv"`,
    });
  }
  @Get("forecast") forecast(
    @Query() query: AnalyticsQueryDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.analytics.forecast(query, user);
  }
}
