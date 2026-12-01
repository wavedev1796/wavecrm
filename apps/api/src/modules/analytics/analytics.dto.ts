import { Transform } from "class-transformer";
import { DEAL_CHANNELS, DEAL_PRIORITIES, type DealChannel, type DealPriority } from "@wave/shared";
import {
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
} from "class-validator";

const date = () =>
  Transform(({ value }) =>
    typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
      ? value
      : value,
  );

export class AnalyticsQueryDto {
  @IsOptional() @date() @Matches(/^\d{4}-\d{2}-\d{2}$/) from?: string;
  @IsOptional() @date() @Matches(/^\d{4}-\d{2}-\d{2}$/) to?: string;
  @IsOptional() @IsString() ownerId?: string;
  @IsOptional() @IsString() pipelineId?: string;
  @IsOptional() @Matches(new RegExp(`^(${DEAL_CHANNELS.join("|")})$`)) channel?: DealChannel;
  @IsOptional() @Matches(new RegExp(`^(${DEAL_PRIORITIES.join("|")})$`)) priority?: DealPriority;
}

export class GoalQueryDto {
  @IsOptional()
  @Transform(({ value }) => Number(value))
  @IsInt()
  @Min(2000)
  @Max(9999)
  year?: number;
  @IsOptional()
  @Transform(({ value }) => Number(value))
  @IsInt()
  @Min(1)
  @Max(12)
  month?: number;
}

export class UpsertGoalDto {
  @IsString() userId!: string;
  @Transform(({ value }) => Number(value))
  @IsInt()
  @Min(2000)
  @Max(9999)
  year!: number;
  @Transform(({ value }) => Number(value))
  @IsInt()
  @Min(1)
  @Max(12)
  month!: number;
  @Transform(({ value }) =>
    typeof value === "string" && /^\d+(\.\d{1,2})?$/.test(value)
      ? Number(value)
      : value,
  )
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(999999999999.99)
  amount!: number;
}
