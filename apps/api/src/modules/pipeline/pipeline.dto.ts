import { applyDecorators } from "@nestjs/common";
import { PaginationDto } from "../../common/dto/pagination.dto";
import { activityDate } from "../activities/activities.dto";
import { MAX_DEAL_VALUE } from "./deal-rules";
import {
  ApiProperty,
  ApiPropertyOptional,
  PartialType,
  PickType,
} from "@nestjs/swagger";
import { Transform, Type } from "class-transformer";
import {
  ACTIVITY_TYPES,
  cleanText,
  DEAL_STATUSES,
  DEAL_CHANNELS,
  DEAL_PRIORITIES,
  DEAL_TYPES,
  IVA_SUGGESTIONS,
  LOSS_REASONS,
  REJECTION_REASONS,
  STAGE_REQUIREMENTS,
  WIN_APPROVAL_STATUSES,
  type ActivityType,
  type DealChannel,
  type DealPriority,
  type DealStatus,
  type DealType,
  type LossReason,
  type StageRequirement,
  type WinApprovalStatus,
} from "@wave/shared";
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsDate,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  Min,
  ValidateIf,
  ValidateNested,
  isISO8601,
} from "class-validator";

/** `multiline`: notas y motivos conservan sus saltos de línea; el resto queda en una sola línea. */
const text = (label: string, max = 100, min = 1, multiline = false) =>
  applyDecorators(
    Transform(({ value }: { value: unknown }) =>
      typeof value === "string" ? cleanText(value, multiline) : value,
    ),
    IsString({ message: "Ingresa " + label + "." }),
    Length(min, max, {
      message:
        "Revisa " + label + ": entre " + min + " y " + max + " caracteres.",
    }),
  );
/** Solo un decimal escrito en cifras pasa a número: «1e3», «0x10» o «Infinity» siguen siendo texto y fallan la validación. */
const NUMBER_TEXT = /^-?\d+(\.\d+)?$/;
const numeric = () =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === "string" && NUMBER_TEXT.test(value.trim())
      ? Number(value)
      : value,
  );
/** Texto ISO 8601 → Date, con su mensaje si no lo es. */
const isoDate = (message: string) =>
  applyDecorators(
    Transform(({ value }: { value: unknown }) =>
      typeof value === "string" && isISO8601(value, { strict: true })
        ? new Date(value)
        : value,
    ),
    IsDate({ message }),
  );

/** Filtro de /pipeline y /cotizaciones por la aprobación de la cotización aceptada (CRM-105). */
const approval = () =>
  applyDecorators(
    ApiPropertyOptional({ enum: WIN_APPROVAL_STATUSES }),
    IsOptional(),
    IsIn([...WIN_APPROVAL_STATUSES], { message: "Elige un estado de aprobación válido." }),
  );

const AMOUNT_INVALID = "Ingresa un monto valido con hasta dos decimales.";
const POSITION_INVALID = "La posicion debe ser un entero.";
const PROBABILITY_INVALID = "La probabilidad debe estar entre 0 y 100.";
export const IVA_INVALID = "El IVA debe ser un porcentaje entero entre 0 y 100.";
const REQUIREMENTS_INVALID = "Elige requisitos válidos y sin repetir.";
const STALE_DAYS_INVALID = "Los días sin actividad deben ser un entero entre 1 y 365.";
const PAYMENT_CONFIRMED_INVALID = "Indica si se comprobó el pago con true o false.";
// El máximo de Decimal(14,2): como número para @Max y dentro de los mensajes de monto.
const MAX_MONEY = Number(MAX_DEAL_VALUE);
const BUDGET_INVALID =
  "Ingresa un presupuesto válido de hasta " + MAX_DEAL_VALUE + ".";

export class CreatePipelineDto {
  @ApiProperty({ example: "Ventas Ecuador" })
  @text("el nombre", 100, 2)
  name!: string;
  @ApiPropertyOptional()
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsBoolean({ message: "Indica si el pipeline es principal con true o false." })
  isDefault?: boolean;
}
export class UpdatePipelineDto extends PartialType(CreatePipelineDto, {
  skipNullProperties: false,
}) {}
export class CreateStageDto {
  @ApiProperty() @text("el nombre de la etapa", 80, 2) name!: string;
  @ApiProperty()
  @numeric()
  @Min(0, { message: POSITION_INVALID })
  @Max(1000000, { message: POSITION_INVALID })
  @IsInt({ message: POSITION_INVALID })
  position!: number;
  @ApiProperty()
  @numeric()
  @Min(0, { message: PROBABILITY_INVALID })
  @Max(100, { message: PROBABILITY_INVALID })
  @IsInt({ message: PROBABILITY_INVALID })
  probability!: number;
  @ApiPropertyOptional()
  @IsOptional()
  @Matches(/^#[0-9a-fA-F]{6}$/, { message: "Elige un color valido." })
  color?: string;
  @ApiPropertyOptional({ enum: STAGE_REQUIREMENTS, isArray: true, description: "Requisitos para entrar a la etapa" })
  @IsOptional()
  @IsArray({ message: REQUIREMENTS_INVALID })
  @ArrayUnique({ message: REQUIREMENTS_INVALID })
  @IsIn([...STAGE_REQUIREMENTS], { each: true, message: REQUIREMENTS_INVALID })
  requirements?: StageRequirement[];
  @ApiPropertyOptional({ description: "Días sin actividad para marcar un negocio «En riesgo»; null = sin alerta" })
  @IsOptional()
  @numeric()
  @Min(1, { message: STALE_DAYS_INVALID })
  @Max(365, { message: STALE_DAYS_INVALID })
  @IsInt({ message: STALE_DAYS_INVALID })
  staleDays?: number | null;
}
export class UpdateStageDto extends PartialType(CreateStageDto, {
  skipNullProperties: false,
}) {}
export class CreateDealDto {
  @ApiProperty() @text("el nombre del negocio", 160, 2) title!: string;
  @ApiPropertyOptional({ description: "Monto estimado; opcional mientras no se conozca" })
  @IsOptional()
  @numeric()
  @Min(0, { message: AMOUNT_INVALID })
  @Max(MAX_MONEY, { message: AMOUNT_INVALID })
  @IsNumber({ maxDecimalPlaces: 2 }, { message: AMOUNT_INVALID })
  value?: number | null;
  @ApiProperty() @text("el pipeline") pipelineId!: string;
  @ApiProperty() @text("la etapa") stageId!: string;
  @ApiPropertyOptional() @IsOptional() @text("el contacto") contactId?:
    string | null;
  @ApiPropertyOptional() @IsOptional() @text("la empresa") companyId?:
    string | null;
  @ApiPropertyOptional() @IsOptional() @text("el responsable") ownerId?:
    string | null;
  @ApiPropertyOptional({ enum: DEAL_CHANNELS })
  @IsOptional()
  @IsIn([...DEAL_CHANNELS], { message: "Elige un canal de contacto válido." })
  channel?: DealChannel | null;
  @ApiPropertyOptional({ description: "Fecha del primer contacto (día de Ecuador)" })
  @IsOptional()
  @isoDate("Ingresa la fecha del primer contacto.")
  contactedAt?: Date | null;
  @ApiPropertyOptional({ maxLength: 120 })
  @IsOptional()
  @text("el detalle del canal", 120, 2)
  channelDetail?: string | null;
  @ApiPropertyOptional({ description: "Contexto o resumen de la primera interacción" })
  @IsOptional()
  @text("el contexto inicial", 2000, 2, true)
  description?: string | null;
  @ApiPropertyOptional({ enum: DEAL_PRIORITIES, default: "MEDIUM" })
  @IsOptional()
  @IsIn([...DEAL_PRIORITIES], { message: "Elige una prioridad válida." })
  priority?: DealPriority;
  @ApiPropertyOptional({ enum: DEAL_TYPES })
  @IsOptional()
  @IsIn([...DEAL_TYPES], { message: "Elige un tipo de negocio válido." })
  dealType?: DealType | null;
  @ApiPropertyOptional()
  @IsOptional()
  @isoDate("Ingresa una fecha valida.")
  expectedClose?: Date | null;
  @ApiPropertyOptional({ description: "Necesidad del cliente" })
  @IsOptional()
  @text("la necesidad", 2000, 2, true)
  need?: string | null;
  @ApiPropertyOptional({ description: "Solución de interés" })
  @IsOptional()
  @text("la solución", 2000, 2, true)
  solution?: string | null;
  @ApiPropertyOptional({ description: "Presupuesto evaluado (USD)" })
  @IsOptional()
  @numeric()
  @Min(0, { message: BUDGET_INVALID })
  @Max(MAX_MONEY, { message: BUDGET_INVALID })
  @IsNumber({ maxDecimalPlaces: 2 }, { message: BUDGET_INVALID })
  budget?: number | null;
  @ApiPropertyOptional({ description: "Por qué el presupuesto aún no se conoce" })
  @IsOptional()
  @text("la justificación del presupuesto", 1000, 2, true)
  budgetNote?: string | null;
  @ApiPropertyOptional({ description: "Persona decisora" })
  @IsOptional()
  @text("la persona decisora", 160, 2)
  decisionMaker?: string | null;
  @ApiPropertyOptional({ description: "El vendedor considera viable el negocio" })
  @IsOptional()
  @IsBoolean({ message: "Indica la viabilidad con true o false." })
  viable?: boolean | null;
  @ApiPropertyOptional({ description: "Evidencia de la viabilidad" })
  @IsOptional()
  @text("la evidencia de viabilidad", 1000, 10, true)
  viabilityNote?: string | null;
}
export class UpdateDealDto extends PartialType(CreateDealDto, {
  skipNullProperties: false,
}) {}
const reason = () => text("el motivo", 500, 2, true);
/** Etapa que la persona veía: si ya cambió, el API responde 409 en vez de pisar el cambio de otro. */
class FromStageDto {
  @ApiPropertyOptional() @IsOptional() @text("la etapa de origen") fromStageId?: string;
}
export class MoveDealDto extends FromStageDto {
  @ApiProperty() @text("la etapa") stageId!: string;
  @ApiPropertyOptional({ description: "Obligatorio al retroceder o reabrir" })
  @IsOptional()
  @reason()
  reason?: string;
  @ApiPropertyOptional({ description: "Fecha real de cierre al mover a una etapa de 100 %" })
  @IsOptional()
  @isoDate("Ingresa la fecha real de cierre.")
  closedAt?: Date;
  @ApiPropertyOptional({ description: "¿Se comprobó el pago? Al mover a una etapa de 100 % (P8)" })
  @IsOptional()
  @IsBoolean({ message: PAYMENT_CONFIRMED_INVALID })
  paymentConfirmed?: boolean;
}
export class WinDealDto extends FromStageDto {
  @ApiProperty({ example: "2026-10-10T00:00:00.000Z" })
  @isoDate("Ingresa la fecha real de cierre.")
  closedAt!: Date;
  @ApiPropertyOptional({ description: "¿Se comprobó el pago? Sin true no se gana (P8)" })
  @IsOptional()
  @IsBoolean({ message: PAYMENT_CONFIRMED_INVALID })
  paymentConfirmed?: boolean;
}
export class ReopenDealDto {
  @ApiProperty() @reason() reason!: string;
}
export class TransitionQueryDto {
  @ApiProperty({ description: "Id de etapa, WON, LOST, REJECTED o REOPEN" })
  @text("el destino")
  to!: string;
}
/** Detalle del motivo de un cierre: obligatorio con «Otro». */
const closeDetail = () =>
  applyDecorators(
    ApiPropertyOptional(),
    ValidateIf(
      (dto: { lossReason?: string; lossDetail?: unknown }) =>
        dto.lossReason === "OTHER" || dto.lossDetail != null,
    ),
    text("el detalle del motivo", 500, 2, true),
  );
/** Seguimiento opcional de un perdido: queda como actividad pendiente del negocio. */
export class FollowUpDto {
  @ApiProperty({ enum: ACTIVITY_TYPES })
  @IsIn([...ACTIVITY_TYPES], { message: "Elige el tipo del seguimiento." })
  type!: ActivityType;
  @ApiProperty({ example: "Retomar la propuesta" })
  @text("el asunto del seguimiento", 160, 2)
  subject!: string;
  @ApiProperty({ example: "2027-01-25" })
  @activityDate("Ingresa la fecha del seguimiento.")
  dueAt!: Date;
}
export class LoseDealDto extends FromStageDto {
  @ApiProperty({ enum: LOSS_REASONS })
  @IsIn([...LOSS_REASONS], { message: "Elige el motivo de la pérdida." })
  lossReason!: LossReason;
  @closeDetail() lossDetail?: string;
  @ApiPropertyOptional({ type: FollowUpDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => FollowUpDto)
  followUp?: FollowUpDto;
}
export class RejectDealDto extends FromStageDto {
  @ApiProperty({ enum: REJECTION_REASONS })
  @IsIn([...REJECTION_REASONS], { message: "Elige el motivo del rechazo." })
  lossReason!: LossReason;
  @closeDetail() lossDetail?: string;
}
const IDS_INVALID = "Elige entre 1 y 100 negocios, sin repetir.";
export class DeleteDealsDto {
  @ApiProperty({ type: [String] })
  @IsArray({ message: IDS_INVALID })
  @ArrayMinSize(1, { message: IDS_INVALID })
  @ArrayMaxSize(100, { message: IDS_INVALID })
  @ArrayUnique({ message: IDS_INVALID })
  @IsString({ each: true, message: IDS_INVALID })
  ids!: string[];
}
export class DealItemDto {
  @ApiPropertyOptional({ example: "Pagina web corporativa", description: "Requerida si la línea es manual" })
  @ValidateIf((line: DealItemDto) => !line.productId)
  @text("la descripción del producto", 200, 2)
  description?: string;
  @ApiProperty({ example: 1 })
  @numeric()
  @Min(0.01, { message: "La cantidad debe ser mayor que cero." })
  @Max(999999.99, { message: "La cantidad máxima es 999999.99." })
  @IsNumber(
    { maxDecimalPlaces: 2 },
    { message: "Ingresa una cantidad con hasta dos decimales." },
  )
  quantity!: number;
  @ApiPropertyOptional({ example: 1400, description: "Si se envía productId, el servidor usa el precio del catálogo" })
  @ValidateIf((line: DealItemDto) => !line.productId)
  @numeric()
  @Min(0, { message: "El precio no puede ser negativo." })
  @Max(MAX_MONEY, { message: "El precio máximo es " + MAX_DEAL_VALUE + "." })
  @IsNumber(
    { maxDecimalPlaces: 2 },
    { message: "Ingresa un precio válido con hasta dos decimales." },
  )
  unitPrice?: number;
  @ApiPropertyOptional({ example: IVA_SUGGESTIONS[0], minimum: 0, maximum: 100, description: "Si se envía productId, el servidor usa su tarifa" })
  @ValidateIf((line: DealItemDto) => !line.productId)
  @numeric()
  @Min(0, { message: IVA_INVALID })
  @Max(100, { message: IVA_INVALID })
  @IsInt({ message: IVA_INVALID })
  taxRate?: number;
  @ApiPropertyOptional({ example: 0, minimum: 0, maximum: 100, description: "Descuento porcentual" })
  @IsOptional()
  @numeric()
  @Min(0, { message: "El descuento debe estar entre 0 y 100%." })
  @Max(100, { message: "El descuento debe estar entre 0 y 100%." })
  @IsInt({ message: "El descuento debe ser un porcentaje entero." })
  discountRate?: number;
  @ApiPropertyOptional({ description: "Vincula la línea con un producto activo del catálogo" })
  @IsOptional()
  @IsString()
  @Length(1, 40, { message: "El producto no es válido." })
  productId?: string;
}
const PRODUCT_CODE = /^[A-Z0-9][A-Z0-9._-]{0,39}$/;
export class CreateProductDto {
  @ApiProperty({ example: "SERV-CONSULTA" })
  @Transform(({ value }: { value: unknown }) => typeof value === "string" ? value.trim().toUpperCase() : value)
  @IsString({ message: "Ingresa el código del producto." })
  @Matches(PRODUCT_CODE, { message: "Usa letras, números, punto, guion o guion bajo en el código." })
  code!: string;
  @ApiProperty({ example: "Servicio de consultoría" })
  @text("la descripción del producto", 200, 2)
  description!: string;
  @ApiProperty({ example: 75.5, description: "Precio de referencia en USD" })
  @numeric()
  @Min(0, { message: "El precio no puede ser negativo." })
  @Max(MAX_MONEY, { message: "El precio máximo es " + MAX_DEAL_VALUE + "." })
  @IsNumber({ maxDecimalPlaces: 2 }, { message: "Ingresa un precio válido con hasta dos decimales." })
  price!: number;
  @ApiProperty({ minimum: 0, maximum: 100, example: 12 })
  @numeric()
  @Min(0, { message: IVA_INVALID })
  @Max(100, { message: IVA_INVALID })
  @IsInt({ message: IVA_INVALID })
  taxRate!: number;
}
export class UpdateProductDto extends PartialType(CreateProductDto) {
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean({ message: "El estado del producto debe ser verdadero o falso." })
  isActive?: boolean;
}
export class ListProductsDto extends PaginationDto {
  @ApiPropertyOptional() @IsOptional() @text("la búsqueda", 100) search?: string;
  @ApiPropertyOptional({ default: false, description: "ADMIN puede incluir productos inactivos" })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => value === "true" ? true : value === "false" ? false : value)
  @IsBoolean({ message: "includeInactive debe ser verdadero o falso." })
  includeInactive = false;
}
export class CreateDealActivityDto {
  @ApiProperty({ enum: ACTIVITY_TYPES })
  @IsIn([...ACTIVITY_TYPES], { message: "Elige el tipo de actividad." })
  type!: ActivityType;
  @ApiProperty({ example: "Llamar para confirmar la propuesta" })
  @text("el asunto", 160, 2)
  subject!: string;
  @ApiPropertyOptional()
  @IsOptional()
  @activityDate("Ingresa una fecha válida.")
  dueAt?: Date;
  @ApiPropertyOptional()
  @IsOptional()
  @text("la nota", 1000, 1, true)
  description?: string;
  @ApiPropertyOptional({ description: "Con fecha, la actividad se registra como ya realizada" })
  @IsOptional()
  @activityDate("Ingresa una fecha válida.")
  completedAt?: Date;
  // Mismo formulario que la agenda (2026-11-11): responsable y recordatorio por correo.
  @ApiPropertyOptional({ description: "Recordatorio por correo; no posterior al vencimiento" })
  @IsOptional()
  @activityDate("Ingresa una fecha de recordatorio válida.")
  reminderAt?: Date;
  @ApiPropertyOptional({ description: "Por defecto, quien la registra" })
  @IsOptional()
  @Matches(/^c[a-z0-9]{20,30}$/i, { message: "El responsable no es válido." })
  assigneeId?: string;
}
const PAYMENT_INVALID = "Ingresa un abono mayor que cero, con hasta dos decimales.";
/** Abono sin comprobante (P6): monto, día del pago y nota opcional. */
export class CreatePaymentDto {
  @ApiProperty({ example: 250.5 })
  @numeric()
  @Min(0.01, { message: PAYMENT_INVALID })
  @Max(MAX_MONEY, { message: PAYMENT_INVALID })
  @IsNumber({ maxDecimalPlaces: 2 }, { message: PAYMENT_INVALID })
  amount!: number;
  @ApiProperty({ example: "2026-11-13T00:00:00.000Z" })
  @isoDate("Ingresa la fecha del abono.")
  paidAt!: Date;
  @ApiPropertyOptional({ example: "Transferencia Banco Pichincha" })
  @IsOptional()
  @text("la nota del abono", 500, 2, true)
  note?: string;
}
export class CreateQuoteDto {
  @ApiProperty({ format: "uuid", description: "Clave estable para reintentar sin crear otra versión." })
  @IsUUID("4", { message: "Ingresa una clave de petición válida." })
  requestKey!: string;
  @ApiProperty({ example: "2026-11-30" })
  @isoDate("Ingresa la vigencia de la propuesta.")
  validUntil!: Date;
  @ApiPropertyOptional({ description: "Por defecto, hoy" })
  @IsOptional()
  @isoDate("Ingresa una fecha de envío válida.")
  sentAt?: Date;
}
export class AcceptQuoteDto {
  @ApiProperty({ example: "2026-10-20" })
  @isoDate("Ingresa la fecha de aceptación.")
  acceptedAt!: Date;
  @ApiProperty({ example: "Orden de compra 55 recibida por correo" })
  @text("la evidencia de aceptación", 500, 2, true)
  acceptanceNote!: string;
}
export class ApproveWinDto {
  @ApiPropertyOptional({ example: "Correcto" })
  @IsOptional()
  @text("la nota de la aprobación", 500, 2, true)
  note?: string;
}
export class RejectWinApprovalDto {
  @ApiProperty({ example: "Falta el RUC o la evidencia de pago" })
  @text("el motivo de la observación", 500, 2, true)
  reason!: string;
}
export class RejectQuoteDto {
  @ApiProperty({ example: "2026-11-13" })
  @isoDate("Ingresa la fecha de rechazo.")
  rejectedAt!: Date;
  @ApiProperty({ example: "El cliente eligió otra alternativa" })
  @text("el motivo del rechazo", 500, 2)
  rejectionNote!: string;
}
export class ListQuotesDto extends PaginationDto {
  @ApiPropertyOptional() @IsOptional() @text("el negocio") dealId?: string;
  @ApiPropertyOptional({ description: "Número COT, título del negocio, empresa o contacto" })
  @IsOptional() @text("la búsqueda", 100) search?: string;
  @ApiPropertyOptional({ enum: ["DRAFT", "SENT", "ACCEPTED", "REJECTED", "EXPIRED", "SUPERSEDED"] })
  @IsOptional()
  @IsIn(["DRAFT", "SENT", "ACCEPTED", "REJECTED", "EXPIRED", "SUPERSEDED"])
  status?: string;
  @approval() approval?: WinApprovalStatus;
}
export class SaveDealItemsDto {
  @ApiProperty({ type: [DealItemDto] })
  @IsArray({ message: "Envía la lista de productos." })
  @ArrayMaxSize(100, { message: "Un negocio admite hasta 100 productos." })
  @ValidateNested({ each: true })
  @Type(() => DealItemDto)
  items!: DealItemDto[];
}
export class BoardQueryDto extends PickType(PaginationDto, ["page"] as const) {
  @ApiPropertyOptional()
  @ValidateIf(
    (query: BoardQueryDto) =>
      query.column !== undefined || query.pipelineId !== undefined,
  )
  @text("el pipeline")
  pipelineId?: string;
  @ApiPropertyOptional({ description: "Id de etapa o LOST: trae solo esa columna, por páginas" })
  @IsOptional()
  @text("la columna")
  column?: string;
  @ApiPropertyOptional({ enum: DEAL_CHANNELS }) @IsOptional() @IsIn([...DEAL_CHANNELS]) channel?: DealChannel;
  @ApiPropertyOptional({ enum: DEAL_PRIORITIES }) @IsOptional() @IsIn([...DEAL_PRIORITIES]) priority?: DealPriority;
  @approval() approval?: WinApprovalStatus;
}
export class ListDealsDto extends PaginationDto {
  @ApiPropertyOptional() @IsOptional() @text("el pipeline") pipelineId?: string;
  @ApiPropertyOptional() @IsOptional() @text("la etapa") stageId?: string;
  @ApiPropertyOptional() @IsOptional() @text("el responsable") ownerId?: string;
  @ApiPropertyOptional() @IsOptional() @text("la busqueda") search?: string;
  @ApiPropertyOptional({ enum: DEAL_STATUSES, description: "REJECTED: la papelera" })
  @IsOptional()
  @IsIn([...DEAL_STATUSES], { message: "Elige un estado válido." })
  status?: DealStatus;
  @ApiPropertyOptional({ enum: DEAL_CHANNELS }) @IsOptional() @IsIn([...DEAL_CHANNELS]) channel?: DealChannel;
  @ApiPropertyOptional({ enum: DEAL_PRIORITIES }) @IsOptional() @IsIn([...DEAL_PRIORITIES]) priority?: DealPriority;
}
