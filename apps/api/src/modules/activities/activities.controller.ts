import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { CurrentUser } from "../auth/auth.decorators";
import type { JwtPayload } from "../auth/auth.service";
import type { Actor } from "../pipeline/pipeline.service";
import { ActivitiesService } from "./activities.service";
import {
  CreateActivityDto,
  ActivityHistoryQueryDto,
  ListActivitiesDto,
  UpdateActivityDto,
} from "./activities.dto";

const actor = (user: JwtPayload): Actor => ({ id: user.sub, role: user.role });

@ApiTags("activities")
@ApiBearerAuth()
@Controller("activities")
export class ActivitiesController {
  constructor(private readonly activities: ActivitiesService) {}

  @Get("upcoming")
  @ApiOperation({ summary: "Lista actividades pendientes desde hoy" })
  upcoming(@Query() query: ListActivitiesDto, @CurrentUser() user: JwtPayload) {
    return this.activities.list({ ...query, period: "upcoming" }, actor(user));
  }

  @Get("overdue")
  @ApiOperation({ summary: "Lista actividades pendientes atrasadas" })
  overdue(@Query() query: ListActivitiesDto, @CurrentUser() user: JwtPayload) {
    return this.activities.list({ ...query, period: "overdue" }, actor(user));
  }

  @Get() list(@Query() query: ListActivitiesDto, @CurrentUser() user: JwtPayload) {
    return this.activities.list(query, actor(user));
  }

  @Get("history")
  @ApiOperation({ summary: "Historial paginado de auditoría de actividades" })
  history(@Query() query: ActivityHistoryQueryDto, @CurrentUser() user: JwtPayload) {
    return this.activities.history(query, actor(user));
  }

  @Post() create(
    @Body() dto: CreateActivityDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.activities.create(dto, actor(user));
  }

  @Get(":id") findOne(@Param("id") id: string, @CurrentUser() user: JwtPayload) {
    return this.activities.findOne(id, actor(user));
  }

  @Patch(":id") update(
    @Param("id") id: string,
    @Body() dto: UpdateActivityDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.activities.update(id, dto, actor(user));
  }

  @Patch(":id/complete") complete(
    @Param("id") id: string,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.activities.complete(id, actor(user));
  }

  @Patch(":id/cancel")
  @ApiOperation({ summary: "Cancela una actividad pendiente y conserva su historial" })
  cancel(@Param("id") id: string, @CurrentUser() user: JwtPayload) {
    return this.activities.cancel(id, actor(user));
  }

  @Delete(":id") @HttpCode(204) remove(
    @Param("id") id: string,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.activities.remove(id, actor(user));
  }
}
