import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  Optional,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from "@nestjs/common";
import { createHash } from "node:crypto";
import { Prisma } from "@wave/database";
import { BILLING_UNREACHABLE, type ActivityType, type LossReason, type UserRole, type WinApprovalStatus } from "@wave/shared";
import { PrismaService } from "../prisma/prisma.service";
import {
  AcceptQuoteDto,
  ApproveWinDto,
  BoardQueryDto,
  RejectWinApprovalDto,
  CreateDealActivityDto,
  CreateDealDto,
  CreatePaymentDto,
  CreateQuoteDto,
  CreateProductDto,
  ListQuotesDto,
  ListProductsDto,
  RejectQuoteDto,
  CreatePipelineDto,
  CreateStageDto,
  DealItemDto,
  ListDealsDto,
  UpdateDealDto,
  UpdatePipelineDto,
  UpdateProductDto,
  UpdateStageDto,
} from "./pipeline.dto";
import {
  BOARD_PAGE,
  dealChanges,
  dealMetrics,
  dealTotals,
  ecuadorDayStart,
  ecuadorToday,
  MAX_DEAL_VALUE,
  nextQuoteNumber,
  paymentBalance,
  staleness,
  sumGroups,
  toDay,
} from "./deal-rules";
import {
  pendingChecks,
  type GateFacts,
  type GateStage,
  type GateTarget,
  type Pending,
} from "./stage-gates";
import { assertReminder } from "../activities/activities.service";
import { ApiCacheService } from "../cache/api-cache.service";
import { MailerService } from "../mailer/mailer.service";

const dealInclude = {
  stage: true,
  pipeline: { select: { id: true, name: true } },
  contact: { select: { id: true, firstName: true, lastName: true } },
  company: { select: { id: true, name: true } },
  owner: { select: { id: true, name: true } },
  _count: { select: { items: true } },
} satisfies Prisma.DealInclude;
/** Última actividad completada: con ella se calcula «En riesgo» (P1). `withRisk` la quita de la respuesta. */
const lastDone = {
  where: { status: "COMPLETED" },
  orderBy: [{ completedAt: "desc" }, { id: "desc" }],
  take: 1,
  select: { completedAt: true },
} satisfies Prisma.Deal$activitiesArgs;
const detailBase = { ...dealInclude, activities: lastDone } satisfies Prisma.DealInclude;
/** Tarjeta del tablero: además, la aprobación de su cotización aceptada (CRM-105). `boardCard` la aplana. */
const boardInclude = {
  ...detailBase,
  quotes: { where: { status: "ACCEPTED" }, take: 1, select: { approvalStatus: true } },
} satisfies Prisma.DealInclude;
const dealDetailInclude = {
  ...detailBase,
  contact: {
    select: { id: true, firstName: true, lastName: true, email: true, phone: true },
  },
  company: {
    select: { id: true, name: true, taxId: true, email: true, phone: true },
  },
  items: { orderBy: { position: "asc" } },
  quotes: {
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    include: { approvedBy: { select: { id: true, name: true } } },
  },
  payments: {
    orderBy: [{ paidAt: "desc" }, { createdAt: "desc" }],
    include: { createdBy: { select: { id: true, name: true } } },
  },
} satisfies Prisma.DealInclude;
/** Cambia la última actividad completada por los días sin actividad y si el negocio está en riesgo. */
const withRisk = <
  T extends {
    status: string;
    createdAt: Date;
    stage: { staleDays: number | null } | null;
    activities?: { completedAt: Date | null }[];
  },
>({ activities = [], ...deal }: T) => ({
  ...deal,
  ...staleness(deal, activities[0]?.completedAt ?? null),
});
const boardCard = <
  T extends Parameters<typeof withRisk>[0] & { quotes?: { approvalStatus: WinApprovalStatus | null }[] },
>({ quotes = [], ...deal }: T) => ({
  ...withRisk(deal),
  approvalStatus: deal.status === "OPEN" ? (quotes[0]?.approvalStatus ?? null) : null,
});
type Tx = Prisma.TransactionClient;
/** Quien pide el cambio: su rol decide si puede tocar un negocio cerrado. */
export type Actor = { id: string; role: UserRole };
/** Alcance de lectura: ADMIN ve todo; VENDEDOR, solo lo que tiene a su cargo (sin responsable, solo ADMIN). */
export const ownerScope = (actor: Actor) =>
  actor.role === "ADMIN" ? {} : { ownerId: actor.id };
const hideQuoteRequestKey = <T extends { requestKey: string | null; requestHash: string | null }>(quote: T) => {
  const { requestKey, requestHash, ...visible } = quote;
  void requestKey;
  void requestHash;
  return visible;
};
export type TransitionInput = {
  fromStageId?: string;
  reason?: string;
  closedAt?: Date;
  lossReason?: LossReason;
  lossDetail?: string | null;
  /** Solo al perder: seguimiento opcional, como actividad pendiente. */
  followUp?: { type: ActivityType; subject: string; dueAt: Date };
  /** Solo al editar: el pipeline de destino si cambia. */
  pipelineId?: string;
  /** Solo al ganar: respuesta a «¿Se comprobó el pago?» (P8). */
  paymentConfirmed?: boolean;
};
/** Datos del negocio que necesitan las reglas: etapa, productos y la última propuesta vigente. */
const gateInclude = {
  stage: true,
  items: { select: { quantity: true, unitPrice: true, taxRate: true, discountRate: true } },
  quotes: {
    where: { status: { not: "SUPERSEDED" } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 1,
    select: {
      id: true,
      number: true,
      status: true,
      total: true,
      approvalStatus: true,
      approvedAt: true,
      approvedBy: { select: { name: true } },
    },
  },
} satisfies Prisma.DealInclude;
type GateDeal = Prisma.DealGetPayload<{ include: typeof gateInclude }>;
/** Filtro único de una columna del tablero: una etapa muestra sus abiertos y ganados; LOST, los perdidos. Los rechazados, solo la papelera. */
const columnWhere = (pipelineId: string, column: string, scope: Prisma.DealWhereInput): Prisma.DealWhereInput => ({
  ...(column === "LOST" ? { status: "LOST" } : { stageId: column, status: { in: ["OPEN", "WON"] } }),
  ...scope,
  pipelineId,
});
export type BoardFilter = Pick<BoardQueryDto, "channel" | "priority" | "approval">;
/** Lo que ve quien abre el tablero: su alcance y los filtros elegidos. Vale para columnas, cantidades y métricas. */
const boardScope = (actor: Actor, filter: BoardFilter): Prisma.DealWhereInput => ({
  ...ownerScope(actor),
  ...(filter.channel && { channel: filter.channel }),
  ...(filter.priority && { priority: filter.priority }),
  // Solo cuenta en un negocio abierto: va en AND para no chocar con el estado de la columna.
  ...(filter.approval && {
    AND: [{ status: "OPEN" as const, quotes: { some: { status: "ACCEPTED" as const, approvalStatus: filter.approval } } }],
  }),
});
/** CRM-105: un VENDEDOR gana solo con la cotización aceptada ya aprobada por un ADMIN. */
const needsApproval = (quote: GateDeal["quotes"][number] | undefined, actor: Actor) =>
  actor.role !== "ADMIN" && quote?.status === "ACCEPTED" && quote.approvalStatus !== "APPROVED";
/** Huella de las líneas de un negocio: cambia si cambia cualquier producto, cantidad, precio, IVA o descuento. */
const lineKeys = (
  lines: readonly {
    productId?: string | null;
    description: string;
    quantity: Prisma.Decimal.Value;
    unitPrice: Prisma.Decimal.Value;
    taxRate: number;
    discountRate?: number;
  }[],
) =>
  JSON.stringify(
    lines.map((line) => [
      line.productId ?? null,
      line.description,
      new Prisma.Decimal(line.quantity).toFixed(2),
      new Prisma.Decimal(line.unitPrice).toFixed(2),
      line.taxRate,
      line.discountRate ?? 0,
    ]),
  );
const FORBIDDEN_CLOSED =
  "Solo un administrador puede reversar o modificar un negocio cerrado.";
const APPROVAL_REQUIRED = "Requiere aprobación del administrador antes de cerrar como ganado.";
const ONLY_ADMIN_ASSIGNS = "Solo un administrador asigna un negocio a otra persona.";

@Injectable()
export class PipelineService {
  private readonly logger = new Logger(PipelineService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly cache = new ApiCacheService(),
    private readonly mailer?: MailerService,
  ) {}

  async listProducts(query: ListProductsDto, actor: Actor) {
    return this.cache.getOrSet(`catalog:products:${actor.role}:${actor.id}:${JSON.stringify(query)}`, 300_000, async () => {
    const where: Prisma.ProductWhereInput = {
      ...(actor.role !== "ADMIN" || !query.includeInactive ? { isActive: true } : {}),
      ...(query.search && {
        OR: [
          { code: { contains: query.search, mode: "insensitive" } },
          { description: { contains: query.search, mode: "insensitive" } },
        ],
      }),
    };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.product.findMany({
        where,
        orderBy: [{ description: "asc" }, { id: "asc" }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.product.count({ where }),
    ]);
    return { data, meta: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) } };
    });
  }
  async findProduct(id: string, actor: Actor) {
    const product = await this.prisma.product.findFirst({
      where: { id, ...(actor.role === "ADMIN" ? {} : { isActive: true }) },
    });
    if (!product) throw new NotFoundException("Producto no encontrado.");
    return product;
  }
  createProduct(dto: CreateProductDto, actor: Actor) {
    this.assertCanManageProducts(actor);
    return this.write(async (tx) => {
      const product = await tx.product.create({ data: { ...dto, code: dto.code.trim().toUpperCase() } });
      await tx.auditLog.create({
        data: { action: "CREATED", entityType: "Product", entityId: product.id, userId: actor.id, changes: { code: product.code, description: product.description } },
      });
      return product;
    });
  }
  updateProduct(id: string, dto: UpdateProductDto, actor: Actor) {
    this.assertCanManageProducts(actor);
    return this.write(async (tx) => {
      const current = await tx.product.findUnique({ where: { id } });
      if (!current) throw new NotFoundException("Producto no encontrado.");
      const data = { ...dto, ...(dto.code !== undefined ? { code: dto.code.trim().toUpperCase() } : {}) };
      const product = await tx.product.update({ where: { id }, data });
      const changes: Record<string, { from: string; to: string }> = {};
      for (const key of Object.keys(data) as (keyof typeof data)[]) {
        const before = current[key as keyof typeof current];
        const after = product[key as keyof typeof product];
        if (before !== after) changes[key] = { from: String(before), to: String(after) };
      }
      await tx.auditLog.create({
        data: { action: "UPDATED", entityType: "Product", entityId: id, userId: actor.id, changes },
      });
      return product;
    });
  }

  listOwners() {
    return this.cache.getOrSet("catalog:owners:active", 300_000, () => this.prisma.user.findMany({
      where: { active: true, activatedAt: { not: null } },
      select: { id: true, name: true },
      orderBy: [{ name: "asc" }, { id: "asc" }],
    }));
  }
  listPipelines() {
    return this.cache.getOrSet("catalog:pipelines:stages", 300_000, () => this.prisma.pipeline.findMany({
      include: { stages: { orderBy: { position: "asc" } } },
      orderBy: [{ isDefault: "desc" }, { name: "asc" }, { id: "asc" }],
    }));
  }
  createPipeline(dto: CreatePipelineDto) {
    return this.write(async (tx) => {
      const first = !(await tx.pipeline.count());
      const isDefault = first || dto.isDefault === true;
      if (isDefault)
        await tx.pipeline.updateMany({
          where: { isDefault: true },
          data: { isDefault: false },
        });
      return tx.pipeline.create({ data: { name: dto.name, isDefault } });
    });
  }
  updatePipeline(id: string, dto: UpdatePipelineDto) {
    return this.write(async (tx) => {
      const current = await tx.pipeline.findUnique({ where: { id } });
      if (!current) throw new NotFoundException("Pipeline no encontrado.");
      if (current.isDefault && dto.isDefault === false)
        throw new BadRequestException(
          "Elige otro pipeline predeterminado antes de cambiar este.",
        );
      if (dto.isDefault)
        await tx.pipeline.updateMany({
          where: { isDefault: true },
          data: { isDefault: false },
        });
      return tx.pipeline.update({ where: { id }, data: dto });
    });
  }
  deletePipeline(id: string) {
    return this.write(async (tx) => {
      const pipeline = await tx.pipeline.findUnique({ where: { id } });
      if (!pipeline) throw new NotFoundException("Pipeline no encontrado.");
      if (pipeline.isDefault)
        throw new BadRequestException(
          "No se puede eliminar el pipeline predeterminado.",
        );
      if (await tx.deal.count({ where: { pipelineId: id } }))
        throw new ConflictException(
          "Este pipeline tiene negocios. Reasignalos antes de eliminarlo.",
        );
      if (
        await tx.dealStageHistory.count({
          where: {
            OR: [
              { fromStage: { pipelineId: id } },
              { toStage: { pipelineId: id } },
            ],
          },
        })
      )
        throw new ConflictException(
          "Este pipeline conserva historial y no se puede eliminar.",
        );
      await tx.pipeline.delete({ where: { id } });
    });
  }
  createStage(pipelineId: string, dto: CreateStageDto, actor: Actor) {
    return this.write(async (tx) => {
      if (dto.requirements?.length || dto.staleDays != null) this.assertCanSetRequirements(actor);
      if (!(await tx.pipeline.findUnique({ where: { id: pipelineId } })))
        throw new NotFoundException("Pipeline no encontrado.");
      return tx.stage.create({ data: { ...dto, pipelineId } });
    });
  }
  updateStage(id: string, dto: UpdateStageDto, actor: Actor) {
    return this.write(async (tx) => {
      const stage = await tx.stage.findUnique({ where: { id } });
      if (!stage) throw new NotFoundException("Etapa no encontrada.");
      // Guardar el nombre o el color reenvía los requisitos sin cambios: solo cambiarlos exige ADMIN.
      const current = new Set(stage.requirements);
      if (
        (dto.requirements &&
          (dto.requirements.length !== current.size ||
            dto.requirements.some((code) => !current.has(code)))) ||
        (dto.staleDays !== undefined && dto.staleDays !== stage.staleDays)
      )
        this.assertCanSetRequirements(actor);
      if (dto.position !== undefined && dto.position !== stage.position) {
        const other = await tx.stage.findUnique({
          where: {
            pipelineId_position: {
              pipelineId: stage.pipelineId,
              position: dto.position,
            },
          },
        });
        if (other) {
          const last = await tx.stage.aggregate({
            where: { pipelineId: stage.pipelineId },
            _max: { position: true },
          });
          await tx.stage.update({
            where: { id },
            data: { position: (last._max.position ?? 0) + 1 },
          });
          await tx.stage.update({
            where: { id: other.id },
            data: { position: stage.position },
          });
        }
      }
      return tx.stage.update({ where: { id }, data: dto });
    });
  }
  deleteStage(id: string) {
    return this.write(async (tx) => {
      // Si no existe, los conteos dan 0 y el delete lanza P2025: write() responde 404.
      if (await tx.deal.count({ where: { stageId: id } }))
        throw new ConflictException(
          "Mueve sus negocios antes de eliminar la etapa.",
        );
      if (
        await tx.dealStageHistory.count({
          where: { OR: [{ fromStageId: id }, { toStageId: id }] },
        })
      )
        throw new ConflictException(
          "Esta etapa conserva historial y no se puede eliminar.",
        );
      await tx.stage.delete({ where: { id } });
    });
  }
  async listDeals(query: ListDealsDto, actor: Actor) {
    const where: Prisma.DealWhereInput = {
      AND: [ownerScope(actor)], // aparte de ownerId: pedir el de otro devuelve vacío, no lo propio
      pipelineId: query.pipelineId,
      stageId: query.stageId,
      ownerId: query.ownerId,
      status: query.status,
      channel: query.channel,
      priority: query.priority,
      ...(query.search && {
        title: { contains: query.search, mode: "insensitive" },
      }),
    };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.deal.findMany({
        where,
        include: dealInclude,
        orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.deal.count({ where }),
    ]);
    return {
      data,
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
      },
    };
  }
  async board(pipelineId: string | undefined, actor: Actor, filter: BoardFilter = {}) {
    const scope = boardScope(actor, filter);
    return this.prisma.$transaction(
      async (tx) => {
        const pipeline = pipelineId
          ? await tx.pipeline.findUnique({ where: { id: pipelineId } })
          : await tx.pipeline.findFirst({
              orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
            });
        if (!pipeline)
          throw new NotFoundException("No hay un pipeline configurado.");
        const stages = await tx.stage.findMany({
          where: { pipelineId: pipeline.id },
          orderBy: { position: "asc" },
        });
        // Cantidad y valor de cada columna y las métricas salen de todos los negocios, no de la página cargada.
        const groups = await tx.deal.groupBy({
          by: ["stageId", "status"],
          where: { ...scope, pipelineId: pipeline.id },
          _count: { _all: true },
          _sum: { value: true },
        });
        const column = async (key: string, rows: typeof groups) => ({
          ...sumGroups(rows),
          deals: await this.columnDeals(tx, pipeline.id, key, 1, scope),
        });
        const columns = [];
        for (const stage of stages)
          columns.push({
            ...stage,
            ...(await column(
              stage.id,
              groups.filter(
                (g) => g.stageId === stage.id && (g.status === "OPEN" || g.status === "WON"),
              ),
            )),
          });
        return {
          pipeline,
          stages: columns,
          lost: await column(
            "LOST",
            groups.filter((g) => g.status === "LOST"),
          ),
          metrics: dealMetrics(groups),
        };
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
        timeout: 15000, // una consulta por columna: con 5 s por defecto corre el mismo riesgo que la ficha contra Neon
      },
    );
  }
  /** "Ver más": la página siguiente de una columna, con el mismo filtro y orden que el tablero. */
  async boardColumn(pipelineId: string, column: string, page: number, actor: Actor, filter: BoardFilter = {}) {
    return {
      deals: await this.columnDeals(this.prisma, pipelineId, column, page, boardScope(actor, filter)),
      page,
    };
  }
  private async columnDeals(tx: Tx, pipelineId: string, column: string, page: number, scope: Prisma.DealWhereInput) {
    const deals = await tx.deal.findMany({
      where: columnWhere(pipelineId, column, scope),
      include: boardInclude,
      orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
      skip: (page - 1) * BOARD_PAGE,
      take: BOARD_PAGE,
    });
    return deals.map(boardCard);
  }
  createDeal(dto: CreateDealDto, actor: Actor) {
    return this.write(async (tx) => {
      if (!dto.contactId && !dto.companyId)
        throw new BadRequestException(
          "Asocia el negocio a un contacto o una empresa.",
        );
      const stage = await this.requireStage(tx, dto.stageId, dto.pipelineId);
      if (stage.probability === 100)
        throw new BadRequestException(
          "Crea el negocio en otra etapa y gánalo desde su ficha.",
        );
      const ownerId = dto.ownerId || actor.id;
      this.assertCanAssign(ownerId, actor);
      await this.requireOwner(tx, ownerId);
      // Un alta pasa por las mismas reglas: en una etapa con requisitos se exigen desde el inicio.
      const facts: GateFacts = {
        status: "OPEN",
        stage: null,
        contactId: dto.contactId ?? null,
        ownerId,
        need: dto.need ?? null,
        solution: dto.solution ?? null,
        budget: dto.budget ?? null,
        budgetNote: dto.budgetNote ?? null,
        expectedClose: dto.expectedClose ?? null,
        hasInteraction: Boolean(dto.channel && dto.contactedAt && dto.description?.trim()),
        hasNextActivity: false,
        quote: null,
        itemsTotal: null,
        viable: dto.viable ?? null,
        viabilityNote: dto.viabilityNote ?? null,
      };
      const stages = await this.gateStages(tx, [stage.pipelineId]);
      this.rejectPending(
        pendingChecks(facts, { kind: "stage", stage }, stages, {}, ecuadorToday()),
      );
      const deal = await tx.deal.create({
        data: { ...dto, ownerId },
        include: dealInclude,
      });
      if (dto.channel && dto.contactedAt && dto.description?.trim()) {
        const contactedDay = toDay(dto.contactedAt);
        if (contactedDay > ecuadorToday())
          throw new BadRequestException("La fecha del primer contacto no puede ser futura.");
        const type: ActivityType = dto.channel === "WHATSAPP" ? "WHATSAPP"
          : dto.channel === "PHONE" ? "CALL"
          : dto.channel === "EMAIL" ? "EMAIL"
          : dto.channel === "IN_PERSON" ? "MEETING" : "TASK";
        await tx.activity.create({
          data: {
            type,
            subject: `Primera interacción · ${dto.channel}`,
            description: dto.description.trim(),
            status: "COMPLETED",
            completedAt: ecuadorDayStart(contactedDay),
            dealId: deal.id,
            assigneeId: ownerId,
            createdById: actor.id,
          },
        });
      }
      await this.recordMove(tx, deal.id, null, stage.id, actor.id);
      return deal;
    });
  }
  updateDeal(id: string, dto: UpdateDealDto, actor: Actor) {
    return this.write(async (tx) => {
      const names = { contact: dealInclude.contact, company: dealInclude.company, owner: dealInclude.owner };
      const current = await tx.deal.findFirst({
        where: { id, ...ownerScope(actor) },
        include: { stage: true, _count: { select: { items: true } }, ...names },
      });
      if (!current) throw new NotFoundException("Negocio no encontrado.");
      this.assertCanChange(current, actor);
      if (dto.value !== undefined && current._count.items)
        throw new BadRequestException(
          "El monto se calcula con los productos. Cámbialos en la ficha del negocio.",
        );
      // Los negocios antiguos sin vinculo pueden moverse; una edicion de sus relaciones debe dejarlos completos.
      if (dto.contactId !== undefined || dto.companyId !== undefined) {
        const contactId =
          dto.contactId === undefined ? current.contactId : dto.contactId;
        const companyId =
          dto.companyId === undefined ? current.companyId : dto.companyId;
        if (!contactId && !companyId)
          throw new BadRequestException(
            "Asocia el negocio a un contacto o una empresa.",
          );
      }
    const { stageId = current.stageId, pipelineId = current.pipelineId, ...fields } = dto;
    if (dto.contactedAt && toDay(dto.contactedAt) > ecuadorToday())
      throw new BadRequestException("La fecha del primer contacto no puede ser futura.");
      await this.requireStage(tx, stageId, pipelineId);
      if (dto.ownerId !== undefined) {
        this.assertCanAssign(dto.ownerId, actor);
        await this.requireOwner(tx, dto.ownerId);
      }
      const updated = await tx.deal.update({ where: { id }, data: fields, include: names });
      // P3: cada campo editado queda con su antes y su después en el historial.
      const changes = dealChanges(current, updated);
      if (Object.keys(changes).length) await this.audit(tx, id, "UPDATED", actor.id, changes);
      // Cambiar la etapa al editar pasa por las mismas reglas que el tablero, ya con los datos recién guardados.
      if (stageId !== current.stageId || pipelineId !== current.pipelineId)
        await this.applyTransition(tx, id, stageId, { pipelineId }, actor);
      return tx.deal.findUniqueOrThrow({ where: { id }, include: dealInclude });
    });
  }
  async deleteDeal(id: string, actor: Actor) {
    await this.write(async (tx) => {
      this.assertCanChange(await this.requireDeal(tx, id, actor), actor);
      await this.assertNoInvoice(tx, id, "eliminar");
      return tx.deal.delete({ where: { id } });
    });
  }
  /** Papelera: borra de una vez los rechazados elegidos (un VENDEDOR, solo los suyos); cada uno deja una fila DELETED en la auditoría. */
  deleteRejected(ids: string[], actor: Actor) {
    return this.write(async (tx) => {
      const deals = await tx.deal.findMany({
        where: { id: { in: ids }, status: "REJECTED", ...ownerScope(actor) },
        select: {
          id: true,
          title: true,
          value: true,
          lossReason: true,
          lossDetail: true,
          contactId: true,
          companyId: true,
          ownerId: true, // la línea de tiempo del contacto muestra el borrado solo a su responsable
        },
      });
      if (
        actor.role !== "ADMIN" &&
        deals.length !== ids.length &&
        (await tx.deal.count({ where: { id: { in: ids }, ...ownerScope(actor) } })) !== ids.length
      )
        throw new NotFoundException("Negocio no encontrado.");
      if (deals.length !== ids.length)
        throw new ConflictException(
          "Solo se eliminan negocios rechazados. Actualiza la papelera.",
        );
      for (const { id } of deals) await this.assertNoInvoice(tx, id, "eliminar");
      await tx.deal.deleteMany({ where: { id: { in: ids }, status: "REJECTED" } });
      await tx.auditLog.createMany({
        data: deals.map(({ id, value, ...deal }) => ({
          action: "DELETED",
          entityType: "Deal",
          entityId: id,
          userId: actor.id,
          changes: { ...deal, value: value?.toFixed(2) ?? null },
        })),
      });
      return { deleted: deals.length };
    });
  }
  // Sin transacción: solo lee, y con relationJoins la ficha son dos consultas en paralelo.
  findDeal(id: string, actor: Actor) {
    return this.detail(this.prisma, id, actor);
  }
  saveItems(id: string, items: DealItemDto[], actor: Actor) {
    return this.write(async (tx) => {
      const deal = await this.requireDeal(tx, id, actor);
      if (deal.status === "WON" || deal.status === "REJECTED")
        throw new ConflictException("Reversa el negocio para cambiar sus productos.");
      this.assertCanChange(deal, actor);
      const normalizedItems: {
        productId: string | null;
        description: string;
        quantity: number;
        unitPrice: Prisma.Decimal.Value;
        taxRate: number;
        discountRate: number;
      }[] = await Promise.all(items.map(async (item) => {
        if (!item.productId) {
          if (item.description === undefined || item.unitPrice === undefined || item.taxRate === undefined)
            throw new BadRequestException("Una línea manual requiere descripción, precio y tarifa.");
          return {
            productId: null,
            description: item.description,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            taxRate: item.taxRate,
            discountRate: item.discountRate ?? 0,
          };
        }
        const product = await tx.product.findUnique({ where: { id: item.productId } });
        if (!product) throw new NotFoundException("Producto no encontrado.");
        if (!product.isActive) throw new ConflictException("El producto está inactivo; elige otro del catálogo.");
        return {
          ...item,
          productId: product.id,
          description: product.description,
          unitPrice: product.price,
          taxRate: product.taxRate,
          discountRate: item.discountRate ?? 0,
        };
      }));
      const totals = dealTotals(normalizedItems);
      const { subtotal } = totals;
      if (subtotal.greaterThan(MAX_DEAL_VALUE))
        throw new BadRequestException(
          `El subtotal de los productos supera el máximo de ${MAX_DEAL_VALUE}.`,
        );
      const before = await tx.dealItem.findMany({ where: { dealId: id }, orderBy: { position: "asc" } });
      // CRM-105: se aprobaron estos productos; con otros (aunque sumen igual) hay que volver a pedirla.
      if (lineKeys(before) !== lineKeys(normalizedItems)) await this.invalidateApproval(tx, id, actor.id);
      await tx.dealItem.deleteMany({ where: { dealId: id } });
      await tx.dealItem.createMany({
        data: normalizedItems.map((item, position) => ({ ...item, dealId: id, position })),
      });
      // Sin productos el monto vuelve a escribirse a mano y conserva el último valor.
      if (items.length && (deal.value == null || !subtotal.equals(deal.value))) {
        await tx.deal.update({ where: { id }, data: { value: subtotal } });
        await this.audit(tx, id, "UPDATED", actor.id, {
          value: { from: deal.value == null ? null : new Prisma.Decimal(deal.value).toFixed(2), to: subtotal.toFixed(2) },
        });
      }
      // Una propuesta con otros importes deja de valer.
      const live = await this.liveQuotes(tx, id);
      await this.supersede(
        tx,
        id,
        live.filter(
          (quote) =>
            !totals.subtotal.equals(quote.subtotal) ||
            !totals.tax.equals(quote.tax) ||
            !totals.total.equals(quote.total),
        ),
        actor.id,
      );
      return this.detail(tx, id);
    });
  }
  /** Propuesta enviada: COT con los productos y sus totales; la enviada o aceptada anterior queda desactualizada. */
  createQuote(dealId: string, dto: CreateQuoteDto, actor: Actor) {
    return this.write(async (tx) => {
      await this.requireOpenDeal(tx, dealId, actor);
      const items = await tx.dealItem.findMany({
        where: { dealId },
        orderBy: { position: "asc" },
        include: { product: true },
      });
      if (!items.length)
        throw new BadRequestException(
          "Agrega sus productos antes de registrar la propuesta.",
        );
      const dealSnapshot = await tx.deal.findUniqueOrThrow({
        where: { id: dealId },
        include: { company: true, contact: true, owner: true, pipeline: true },
      });
      const issuer = await tx.user.findUnique({ where: { id: actor.id }, select: { name: true, email: true } });
      const today = ecuadorToday();
      const sentAt = dto.sentAt ? toDay(dto.sentAt) : today;
      if (sentAt > today)
        throw new BadRequestException("La fecha de envío no puede ser futura.");
      const validUntil = toDay(dto.validUntil);
      if (validUntil < sentAt)
        throw new BadRequestException(
          "La vigencia debe ser igual o posterior a la fecha de envío.",
        );
      const requestHash = createHash("sha256")
        .update(JSON.stringify({
          dealId,
          validUntil: validUntil.toISOString(),
          sentAt: sentAt.toISOString(),
          items: items.map(({ description, quantity, unitPrice, taxRate, discountRate, product }) => ({
            description, quantity: quantity.toString(), unitPrice: unitPrice.toString(),
            taxRate, discountRate: discountRate ?? 0,
            product: product ? { code: product.code, description: product.description } : null,
          })),
        }))
        .digest("hex");
      const previousRequest = await tx.quote.findUnique({ where: { requestKey: dto.requestKey } });
      if (previousRequest) {
        if (previousRequest.dealId !== dealId || previousRequest.requestHash !== requestHash)
          throw new ConflictException("La clave de petición ya se usó con otros datos.");
        return this.detail(tx, dealId);
      }
      await this.invalidateApproval(tx, dealId, actor.id);
      await this.supersede(tx, dealId, await this.liveQuotes(tx, dealId), actor.id);
      const last = await tx.quote.findFirst({
        where: { number: { startsWith: "COT-" } },
        orderBy: { number: "desc" },
        select: { number: true },
      });
      const number = nextQuoteNumber(last?.number);
      const previousVersion = await tx.quote.aggregate({ where: { dealId }, _max: { version: true } });
      const version = (previousVersion._max.version ?? 0) + 1;
      const totals = dealTotals(items);
      await tx.quote.create({
        data: {
          number,
          version,
          requestKey: dto.requestKey,
          requestHash,
          status: "SENT",
          dealId,
          sentAt,
          validUntil,
          ...totals,
          // Copia de lo enviado: si después cambian los productos, la propuesta conserva su detalle.
          items: items.map(({ description, quantity, unitPrice, taxRate, discountRate, product }) => ({
            description,
            quantity: quantity.toString(),
            unitPrice: unitPrice.toString(),
            taxRate,
            discountRate: discountRate ?? 0,
            product: product ? { code: product.code, description: product.description } : null,
          })),
          snapshot: {
            customer: { company: dealSnapshot.company, contact: dealSnapshot.contact },
            issuer: { name: issuer?.name ?? null, email: issuer?.email ?? null },
            deal: { id: dealSnapshot.id, title: dealSnapshot.title, currency: dealSnapshot.currency },
            conditions: { validUntil: validUntil.toISOString() },
          },
        },
      });
      await this.audit(tx, dealId, "QUOTE_SENT", actor.id, {
        quoteNumber: number,
        total: totals.total.toFixed(2),
        validUntil: validUntil.toISOString(),
      });
      return this.detail(tx, dealId);
    });
  }
  /** Aceptación con su evidencia, entre el envío y hoy y dentro de la vigencia. Deja pedida la aprobación del ADMIN (CRM-105). */
  async acceptQuote(dealId: string, quoteId: string, dto: AcceptQuoteDto, actor: Actor) {
    const detail = await this.write(async (tx) => {
      await this.requireOpenDeal(tx, dealId, actor);
      const quote = await tx.quote.findFirst({ where: { id: quoteId, dealId } });
      if (!quote) throw new NotFoundException("Propuesta no encontrada.");
      if (quote.status !== "SENT")
        throw new ConflictException("Solo una propuesta enviada se puede aceptar.");
      const acceptedAt = toDay(dto.acceptedAt);
      if (acceptedAt > ecuadorToday() || (quote.sentAt && acceptedAt < quote.sentAt))
        throw new BadRequestException(
          "La fecha de aceptación debe estar entre el envío y hoy.",
        );
      if (quote.validUntil && acceptedAt > quote.validUntil)
        throw new ConflictException("La propuesta venció; registra una nueva.");
      const changed = await tx.quote.updateMany({
        where: { id: quoteId, dealId, status: "SENT" },
        data: {
          status: "ACCEPTED",
          acceptedAt,
          acceptanceNote: dto.acceptanceNote,
          approvalStatus: "PENDING_APPROVAL",
        },
      });
      if (!changed.count) throw new ConflictException("La cotización cambió; actualiza e inténtalo de nuevo.");
      await this.audit(tx, dealId, "QUOTE_ACCEPTED", actor.id, {
        quoteNumber: quote.number,
        acceptedAt: acceptedAt.toISOString(),
        acceptanceNote: dto.acceptanceNote,
      });
      await this.audit(tx, dealId, "DEAL_WIN_APPROVAL_REQUESTED", actor.id, { quoteNumber: quote.number });
      return this.detail(tx, dealId);
    });
    await this.notifyApproval(dealId, quoteId, actor);
    return detail;
  }
  /** CRM-105: volver a pedir la aprobación de una aceptada: la observaron, se invalidó o es anterior a la regla. */
  async requestWinApproval(dealId: string, quoteId: string, actor: Actor) {
    const detail = await this.write(async (tx) => {
      const quote = await this.requireAcceptedQuote(tx, dealId, quoteId, actor);
      if (quote.approvalStatus === "PENDING_APPROVAL" || quote.approvalStatus === "APPROVED")
        throw new ConflictException("Esta cotización ya tiene una aprobación pedida o concedida.");
      await tx.quote.update({
        where: { id: quoteId },
        data: { approvalStatus: "PENDING_APPROVAL", approvalNote: null },
      });
      await this.audit(tx, dealId, "DEAL_WIN_APPROVAL_REQUESTED", actor.id, { quoteNumber: quote.number });
      return this.detail(tx, dealId);
    });
    await this.notifyApproval(dealId, quoteId, actor);
    return detail;
  }
  approveWin(dealId: string, quoteId: string, dto: ApproveWinDto, actor: Actor) {
    return this.decideWin(dealId, quoteId, actor, async (tx, quote) => {
      await this.recordApproval(tx, dealId, quote, actor.id, dto.note ?? null);
    });
  }
  /** Observar no pierde el negocio: sigue abierto, con el motivo a la vista para corregir y volver a pedir. */
  rejectWinApproval(dealId: string, quoteId: string, dto: RejectWinApprovalDto, actor: Actor) {
    return this.decideWin(dealId, quoteId, actor, async (tx, quote) => {
      await tx.quote.update({
        where: { id: quoteId },
        data: { approvalStatus: "REJECTED", approvalNote: dto.reason },
      });
      await this.audit(tx, dealId, "DEAL_WIN_APPROVAL_REJECTED", actor.id, {
        quoteNumber: quote.number,
        reason: dto.reason,
      });
    });
  }
  private async decideWin(
    dealId: string,
    quoteId: string,
    actor: Actor,
    decide: (tx: Tx, quote: { id: string; number: string }) => Promise<void>,
  ) {
    if (actor.role !== "ADMIN")
      throw new ForbiddenException("Solo un administrador aprueba u observa el cierre.");
    return this.write(async (tx) => {
      const quote = await this.requireAcceptedQuote(tx, dealId, quoteId, actor);
      if (quote.approvalStatus !== "PENDING_APPROVAL")
        throw new ConflictException("Esta cotización no está pendiente de aprobación. Actualiza la ficha.");
      await decide(tx, quote);
      return this.detail(tx, dealId);
    });
  }
  private async recordApproval(
    tx: Tx,
    dealId: string,
    quote: { id: string; number: string },
    adminId: string,
    note: string | null,
  ) {
    const approvedAt = new Date();
    await tx.quote.update({
      where: { id: quote.id },
      data: { approvalStatus: "APPROVED", approvedById: adminId, approvedAt, approvalNote: note },
    });
    await this.audit(tx, dealId, "DEAL_WIN_APPROVED", adminId, { quoteNumber: quote.number, note });
    return approvedAt;
  }
  private async requireAcceptedQuote(tx: Tx, dealId: string, quoteId: string, actor: Actor) {
    await this.requireOpenDeal(tx, dealId, actor);
    const quote = await tx.quote.findFirst({ where: { id: quoteId, dealId } });
    if (!quote) throw new NotFoundException("Cotización no encontrada.");
    if (quote.status !== "ACCEPTED")
      throw new ConflictException("Solo se aprueba una cotización aceptada por el cliente.");
    return quote;
  }
  /** La aprobación pedida o concedida deja de valer cuando cambia lo que se aprobó. */
  private async invalidateApproval(tx: Tx, dealId: string, userId: string) {
    const quotes = await tx.quote.findMany({
      where: { dealId, status: "ACCEPTED", approvalStatus: { in: ["PENDING_APPROVAL", "APPROVED"] } },
      select: { id: true, number: true },
    });
    for (const quote of quotes) {
      await tx.quote.update({
        where: { id: quote.id },
        data: { approvalStatus: null, approvedById: null, approvedAt: null, approvalNote: null },
      });
      await this.audit(tx, dealId, "DEAL_WIN_APPROVAL_INVALIDATED", userId, { quoteNumber: quote.number });
    }
  }
  /** Correo a los ADMIN activos, ya confirmada la escritura: un fallo del correo no deshace la petición. */
  private async notifyApproval(dealId: string, quoteId: string, actor: Actor) {
    const { mailer } = this;
    if (!mailer) return;
    try {
      const [quote, requester, admins] = await Promise.all([
        this.prisma.quote.findUnique({
          where: { id: quoteId },
          select: { number: true, deal: { select: { title: true } } },
        }),
        this.prisma.user.findUnique({ where: { id: actor.id }, select: { name: true } }),
        this.prisma.user.findMany({
          where: { role: "ADMIN", active: true, activatedAt: { not: null }, id: { not: actor.id } },
          select: { name: true, email: true },
        }),
      ]);
      if (!quote) return;
      const sent = await Promise.allSettled(
        admins.map((admin) =>
          mailer.sendWinApprovalRequest(
            admin,
            requester?.name ?? "Un vendedor",
            quote.deal.title,
            quote.number,
            `/pipeline/${encodeURIComponent(dealId)}`,
          ),
        ),
      );
      const failed = sent.filter((result) => result.status === "rejected").length;
      if (failed) this.logger.warn(`No se pudo avisar la aprobación de ${dealId} a ${failed} administrador(es).`);
    } catch {
      this.logger.warn(`No se pudo avisar la aprobación de ${dealId}.`);
    }
  }
  async listQuotes(query: ListQuotesDto, actor: Actor) {
    const contains = { contains: query.search, mode: "insensitive" } as const;
    const where: Prisma.QuoteWhereInput = {
      deal: { ...ownerScope(actor), ...(query.dealId ? { id: query.dealId } : {}) },
      ...(query.status ? { status: query.status as never } : {}),
      ...(query.approval && {
        AND: [{ status: "ACCEPTED" as const, approvalStatus: query.approval, deal: { status: "OPEN" as const } }],
      }),
      // Listado /cotizaciones: busca por número, negocio o cliente vigente del negocio.
      ...(query.search && {
        OR: [
          { number: contains },
          { deal: { title: contains } },
          { deal: { company: { name: contains } } },
          { deal: { contact: { OR: [{ firstName: contains }, { lastName: contains }] } } },
        ],
      }),
    };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.quote.findMany({
        where,
        include: {
          deal: {
            select: {
              id: true, title: true, ownerId: true, currency: true, status: true,
              company: { select: { name: true } },
              contact: { select: { firstName: true, lastName: true } },
            },
          },
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.quote.count({ where }),
    ]);
    return {
      data: data.map(hideQuoteRequestKey),
      meta: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) },
    };
  }
  async findQuote(id: string, actor: Actor) {
    const quote = await this.prisma.quote.findFirst({
      where: { id, deal: ownerScope(actor) },
      include: { deal: { select: { id: true, title: true, ownerId: true } } },
    });
    if (!quote) throw new NotFoundException("Cotización no encontrada.");
    return hideQuoteRequestKey(quote);
  }
  rejectQuote(dealId: string, quoteId: string, dto: RejectQuoteDto, actor: Actor) {
    return this.write(async (tx) => {
      await this.requireOpenDeal(tx, dealId, actor);
      const quote = await tx.quote.findFirst({ where: { id: quoteId, dealId } });
      if (!quote) throw new NotFoundException("Cotización no encontrada.");
      if (quote.status !== "SENT")
        throw new ConflictException("Solo una cotización enviada se puede rechazar.");
      const rejectedAt = toDay(dto.rejectedAt);
      if (rejectedAt > ecuadorToday() || (quote.sentAt && rejectedAt < quote.sentAt))
        throw new BadRequestException("La fecha de rechazo debe estar entre el envío y hoy.");
      if (quote.validUntil && rejectedAt > quote.validUntil)
        throw new ConflictException("La cotización venció; no se puede rechazar fuera de vigencia.");
      const changed = await tx.quote.updateMany({
        where: { id: quoteId, status: "SENT" },
        data: { status: "REJECTED", rejectedAt, rejectionNote: dto.rejectionNote },
      });
      if (!changed.count) throw new ConflictException("La cotización cambió; actualiza e inténtalo de nuevo.");
      await this.audit(tx, dealId, "QUOTE_REJECTED", actor.id, {
        quoteNumber: quote.number, rejectedAt: rejectedAt.toISOString(), rejectionNote: dto.rejectionNote,
      });
      return this.detail(tx, dealId);
    });
  }
  /**
   * Único camino para cambiar de etapa o de estado: mover, ganar (`WON`), perder (`LOST`), rechazar (`REJECTED`), reabrir (`REOPEN`).
   * Comprueba permiso, etapa vista y requisitos con datos guardados; escribe negocio, historial y auditoría juntos.
   */
  transition(id: string, to: string, input: TransitionInput, actor: Actor) {
    return this.write(async (tx) => {
      await this.applyTransition(tx, id, to, input, actor);
      return this.detail(tx, id);
    });
  }
  /** Lo que falta para un cambio, sin escribir: con esto la web arma el modal. Sin transacción: transition() vuelve a comprobar todo. */
  async previewTransition(id: string, to: string, actor: Actor) {
    const { deal, target, pending } = await this.plan(this.prisma, id, to, {}, actor);
    const quote = deal.quotes[0];
    return {
      pending,
      /** Aviso que impide el cambio sin que falten datos: hoy, ganar sin la aprobación del ADMIN. */
      blocked: target?.kind === "won" && needsApproval(quote, actor) ? APPROVAL_REQUIRED : null,
      quote: quote
        ? { id: quote.id, number: quote.number, status: quote.status, approvalStatus: quote.approvalStatus }
        : null,
      items: deal.items.length,
    };
  }
  async history(id: string, actor: Actor) {
    if (!(await this.prisma.deal.count({ where: { id, ...ownerScope(actor) } })))
      throw new NotFoundException("Negocio no encontrado.");
    return this.prisma.dealStageHistory.findMany({
      where: { dealId: id },
      include: {
        fromStage: true,
        toStage: true,
        changedBy: { select: { id: true, name: true } },
      },
      orderBy: [{ changedAt: "desc" }, { id: "desc" }],
    });
  }
  createActivity(dealId: string, dto: CreateDealActivityDto, actor: Actor) {
    return this.write(async (tx) => {
      const deal = await this.requireDeal(tx, dealId, actor);
      if (deal.status === "REJECTED")
        throw new ConflictException("Reversa el negocio para registrar actividades.");
      const { completedAt, assigneeId = actor.id, ...fields } = dto;
      if (completedAt && ecuadorToday(completedAt) > ecuadorToday())
        throw new BadRequestException(
          "Una actividad ya realizada no puede tener fecha futura.",
        );
      if (completedAt && fields.reminderAt)
        throw new BadRequestException("Una actividad ya realizada no lleva recordatorio.");
      assertReminder(fields.dueAt, fields.reminderAt);
      // Mismas reglas que la agenda: el responsable es una cuenta activa.
      if (!(await tx.user.findFirst({ where: { id: assigneeId, active: true }, select: { id: true } })))
        throw new BadRequestException("El responsable debe ser un usuario activo.");
      // Con el contacto del negocio, la actividad aparece también en la ficha del contacto.
      return tx.activity.create({
        data: {
          ...fields,
          ...(completedAt && { status: "COMPLETED", completedAt }),
          dealId,
          contactId: deal.contactId,
          companyId: deal.companyId,
          assigneeId,
          createdById: actor.id,
        },
        include: { assignee: { select: { id: true, name: true } } },
      });
    });
  }
  completeActivity(dealId: string, activityId: string, actor: Actor) {
    return this.write(async (tx) => {
      const activity = await tx.activity.findFirst({
        where: { id: activityId, dealId, deal: ownerScope(actor) },
      });
      if (!activity) throw new NotFoundException("Actividad no encontrada.");
      if (activity.status !== "PENDING")
        throw new ConflictException("La actividad ya no está pendiente.");
      // Quién la completó queda en la auditoría, igual que desde la agenda.
      await tx.auditLog.create({
        data: { action: "COMPLETED", entityType: "Activity", entityId: activityId, userId: actor.id },
      });
      return tx.activity.update({
        where: { id: activityId },
        data: { status: "COMPLETED", completedAt: new Date() },
        include: { assignee: { select: { id: true, name: true } } },
      });
    });
  }
  /**
   * Abono sin comprobante (P6). No puede pasar el saldo: el total con IVA de los productos (o el valor, sin productos)
   * menos lo ya abonado. Un VENDEDOR ajeno recibe 403; un rechazado no recibe abonos.
   */
  addPayment(dealId: string, dto: CreatePaymentDto, actor: Actor) {
    return this.write(async (tx) => {
      const deal = await tx.deal.findFirst({
        where: { id: dealId },
        include: {
          items: { select: { quantity: true, unitPrice: true, taxRate: true, discountRate: true } },
          payments: { select: { amount: true } },
        },
      });
      if (!deal) throw new NotFoundException("Negocio no encontrado.");
      if (actor.role !== "ADMIN" && deal.ownerId !== actor.id)
        throw new ForbiddenException("Solo el responsable del negocio o un administrador puede registrar abonos.");
      if (deal.status === "REJECTED")
        throw new ConflictException("Reversa el negocio para registrar abonos.");
      const paidAt = toDay(dto.paidAt);
      if (paidAt > ecuadorToday())
        throw new BadRequestException("La fecha del abono no puede ser futura.");
      if (paymentBalance(deal, deal.payments).pending.lessThan(dto.amount))
        throw new UnprocessableEntityException("El abono supera el saldo pendiente del negocio.");
      const note = dto.note ?? null;
      await tx.dealPayment.create({
        data: { dealId, amount: dto.amount, paidAt, note, createdById: actor.id },
      });
      await this.audit(tx, dealId, "PAYMENT_ADDED", actor.id, {
        amount: new Prisma.Decimal(dto.amount).toFixed(2),
        paidAt: paidAt.toISOString(),
        note,
      });
      return this.detail(tx, dealId);
    });
  }
  /** Borrar un abono es solo de ADMIN (P11). La auditoría guarda su copia. */
  async deletePayment(dealId: string, paymentId: string, actor: Actor) {
    if (actor.role !== "ADMIN")
      throw new ForbiddenException("Solo un administrador borra un abono.");
    return this.write(async (tx) => {
      const payment = await tx.dealPayment.findFirst({ where: { id: paymentId, dealId } });
      if (!payment) throw new NotFoundException("Abono no encontrado.");
      await tx.dealPayment.delete({ where: { id: paymentId } });
      await this.audit(tx, dealId, "PAYMENT_DELETED", actor.id, {
        amount: payment.amount.toFixed(2),
        paidAt: payment.paidAt.toISOString(),
        note: payment.note,
      });
      return this.detail(tx, dealId);
    });
  }
  private liveQuotes(tx: Tx, dealId: string) {
    return tx.quote.findMany({
      where: { dealId, status: { in: ["SENT", "ACCEPTED"] } },
      select: { id: true, number: true, subtotal: true, tax: true, total: true },
    });
  }
  /** Una propuesta que deja de valer queda desactualizada, nunca se borra, y la línea de tiempo lo registra. */
  private async supersede(
    tx: Tx,
    dealId: string,
    quotes: { id: string; number: string }[],
    userId: string,
  ) {
    if (!quotes.length) return;
    await tx.quote.updateMany({
      where: { id: { in: quotes.map((quote) => quote.id) } },
      data: { status: "SUPERSEDED" },
    });
    for (const quote of quotes)
      await this.audit(tx, dealId, "QUOTE_SUPERSEDED", userId, { quoteNumber: quote.number });
  }
  /** El negocio dentro del alcance de quien pide; uno ajeno responde 404, igual que si no existiera. */
  private async requireDeal(tx: Tx, id: string, actor: Actor) {
    const deal = await tx.deal.findFirst({ where: { id, ...ownerScope(actor) }, include: { stage: true } });
    if (!deal) throw new NotFoundException("Negocio no encontrado.");
    return deal;
  }
  /** Ficha: negocio, productos y cotizaciones. Actividades, etapas y cierres van por GET /deals/:id/timeline. */
  private async detail(tx: Tx, id: string, actor?: Actor) {
    const deal = await tx.deal.findFirst({
      where: { id, ...(actor && ownerScope(actor)) },
      include: dealDetailInclude,
    });
    if (!deal) throw new NotFoundException("Negocio no encontrado.");
    const balance = paymentBalance(deal, deal.payments);
    return {
      ...withRisk(deal),
      ...(Array.isArray(deal.quotes)
        ? { quotes: deal.quotes.map(hideQuoteRequestKey) }
        : {}),
      balance: { due: balance.due.toFixed(2), paid: balance.paid.toFixed(2), pending: balance.pending.toFixed(2) },
    };
  }
  private assertCanSetRequirements(actor: Actor) {
    if (actor.role !== "ADMIN")
      throw new ForbiddenException(
        "Solo un administrador cambia los requisitos y los días sin actividad de una etapa.",
      );
  }
  private assertCanManageProducts(actor: Actor) {
    if (actor.role !== "ADMIN")
      throw new ForbiddenException("Solo un administrador administra el catálogo de productos.");
  }
  private async requireOpenDeal(tx: Tx, id: string, actor: Actor) {
    const deal = await this.requireDeal(tx, id, actor);
    this.assertCanChange(deal, actor);
    if (deal.status !== "OPEN")
      throw new ConflictException("Reversa el negocio para cambiar sus propuestas.");
    return deal;
  }
  /** Un VENDEDOR no pone un negocio a nombre de otro: dejaría de verlo. */
  private assertCanAssign(ownerId: string | null, actor: Actor) {
    if (actor.role !== "ADMIN" && ownerId !== actor.id)
      throw new ForbiddenException(ONLY_ADMIN_ASSIGNS);
  }
  /** Un negocio cerrado solo lo reabre o modifica un ADMIN. */
  private assertCanChange(deal: { status: string }, actor: Actor) {
    if (deal.status !== "OPEN" && actor.role !== "ADMIN")
      throw new ForbiddenException(FORBIDDEN_CLOSED);
  }
  private rejectPending(pending: Pending[]) {
    if (pending.length)
      throw new UnprocessableEntityException({
        message: "Faltan datos para este cambio de etapa.",
        errors: pending,
      });
  }
  /** Resuelve el destino y calcula lo que falta, sin escribir. Sin destino: no hay nada que cambiar. */
  private async plan(
    tx: Tx,
    id: string,
    to: string,
    input: TransitionInput,
    actor: Actor,
  ): Promise<{ deal: GateDeal; target: GateTarget | null; pending: Pending[] }> {
    const deal = await tx.deal.findFirst({ where: { id, ...ownerScope(actor) }, include: gateInclude });
    if (!deal) throw new NotFoundException("Negocio no encontrado.");
    // Su responsable pasa un perdido a rechazado; cualquier otro cambio a un cerrado es solo de ADMIN.
    if (to !== "REJECTED" || deal.status !== "LOST") this.assertCanChange(deal, actor);
    if (input.fromStageId && input.fromStageId !== deal.stageId)
      throw new ConflictException(
        "Otra persona movió este negocio. Actualiza el tablero.",
      );
    const target = await this.resolveTarget(
      tx,
      deal,
      to,
      input.pipelineId ?? deal.pipelineId,
    );
    if (!target) return { deal, target, pending: [] };
    const today = ecuadorToday();
    const stages = await this.gateStages(tx, [
      deal.pipelineId,
      ...(target.kind === "stage" ? [target.stage.pipelineId] : []),
    ]);
    const pending = pendingChecks(
      await this.gateFacts(tx, deal, today),
      target,
      stages,
      {
        reason: input.reason,
        lossReason: input.lossReason,
        closedAt: input.closedAt && toDay(input.closedAt),
        paymentConfirmed: input.paymentConfirmed,
      },
      today,
    );
    return { deal, target, pending };
  }
  private async resolveTarget(
    tx: Tx,
    deal: GateDeal,
    to: string,
    pipelineId: string,
  ): Promise<GateTarget | null> {
    if (to === "LOST") {
      if (deal.status !== "OPEN")
        throw new ConflictException(
          "Reversa el negocio antes de marcarlo como perdido.",
        );
      return { kind: "lost" };
    }
    if (to === "REJECTED") {
      if (deal.status === "REJECTED")
        throw new ConflictException("Este negocio ya está rechazado.");
      if (deal.status === "WON")
        throw new ConflictException("Reversa el negocio antes de rechazarlo.");
      return { kind: "rejected" };
    }
    if (to === "REOPEN") {
      if (deal.status === "OPEN")
        throw new ConflictException("Este negocio ya está abierto.");
      if (deal.status === "WON") await this.assertNoInvoice(tx, deal.id, "reversar");
      // Un ganado vuelve a la etapa de donde vino; un perdido o un rechazado se queda donde estaba.
      const stageId =
        deal.status === "WON" && deal.stage.probability === 100
          ? await this.originStage(tx, deal)
          : deal.stageId;
      const stage =
        (await tx.stage.findUnique({ where: { id: stageId } })) ?? deal.stage;
      return { kind: "reopen", stage };
    }
    const stage =
      to === "WON"
        ? await this.wonStage(tx, deal)
        : await this.requireStage(tx, to, pipelineId);
    if (to === "WON" || stage?.probability === 100) {
      if (deal.status === "WON") {
        if (stage?.id === deal.stageId && to !== "WON") return null;
        throw new ConflictException("Este negocio ya está ganado.");
      }
      if (deal.status !== "OPEN")
        throw new ConflictException("Reversa el negocio antes de ganarlo.");
      return { kind: "won", stage };
    }
    if (!stage || (stage.id === deal.stageId && deal.status === "OPEN"))
      return null;
    // Mover un ganado a otra etapa lo reabre: misma regla que reversar.
    if (deal.status === "WON") await this.assertNoInvoice(tx, deal.id, "reversar");
    return { kind: "stage", stage };
  }
  /**
   * Una factura enviada, autorizada o en camino vive en Wave Billing: borrar o reabrir el negocio la dejaría huérfana.
   * Un FAILED sin respuesta de Billing también bloquea: la factura pudo emitirse; «Reintentar» lo aclara.
   */
  private async assertNoInvoice(tx: Tx, dealId: string, verb: "reversar" | "eliminar") {
    const rows = await tx.billingHandoff.findMany({
      where: { status: { in: ["SENT", "AUTHORIZED", "PENDING", "FAILED"] }, quote: { dealId } },
      select: { status: true, messages: true },
    });
    // ponytail: `messages` es Json; se filtra en memoria (a lo sumo una fila por cotización) en vez de array_contains.
    const unknown = (row: (typeof rows)[number]) =>
      row.status === "FAILED" && Array.isArray(row.messages) && row.messages.includes(BILLING_UNREACHABLE);
    if (rows.some((row) => row.status !== "FAILED"))
      throw new ConflictException(`Esta venta ya tiene factura; anúlala en Wave Billing antes de ${verb}.`);
    if (rows.some(unknown))
      throw new ConflictException(`No se sabe si Wave Billing emitió la factura; usa Reintentar antes de ${verb}.`);
  }
  /** Etapa de ganado: la actual si ya es de 100 % o la primera de 100 % del pipeline (puede no haber). */
  private wonStage(tx: Tx, deal: GateDeal) {
    if (deal.stage.probability === 100) return deal.stage;
    return tx.stage.findFirst({
      where: { pipelineId: deal.pipelineId, probability: 100 },
      orderBy: { position: "asc" },
    });
  }
  private gateStages(tx: Tx, pipelineIds: string[]): Promise<GateStage[]> {
    return tx.stage.findMany({
      where: { pipelineId: { in: [...new Set(pipelineIds)] } },
      orderBy: { position: "asc" },
    });
  }
  private async gateFacts(
    tx: Tx,
    deal: GateDeal,
    today: Date,
  ): Promise<GateFacts> {
    const [interactions, upcoming] = await Promise.all([
      tx.activity.count({
        where: {
          dealId: deal.id,
          status: "COMPLETED",
          type: { in: ["CALL", "EMAIL", "MEETING"] },
        },
      }),
      tx.activity.count({
        where: {
          dealId: deal.id,
          status: "PENDING",
          dueAt: { gte: ecuadorDayStart(today) },
        },
      }),
    ]);
    const quote = deal.quotes[0];
    return {
      status: deal.status,
      stage: deal.stage,
      contactId: deal.contactId,
      ownerId: deal.ownerId,
      need: deal.need,
      solution: deal.solution,
      budget: deal.budget,
      budgetNote: deal.budgetNote,
      expectedClose: deal.expectedClose,
      hasInteraction: interactions > 0,
      hasNextActivity: upcoming > 0,
      quote: quote ? { status: quote.status, total: quote.total } : null,
      itemsTotal: deal.items.length ? dealTotals(deal.items).total : null,
      viable: deal.viable,
      viabilityNote: deal.viabilityNote,
    };
  }
  /** Comprueba el cambio y lo escribe (negocio, historial con motivo y auditoría) en la transacción de quien llama. */
  private async applyTransition(
    tx: Tx,
    id: string,
    to: string,
    input: TransitionInput,
    actor: Actor,
  ) {
    const { deal, target, pending } = await this.plan(tx, id, to, input, actor);
    const quote = deal.quotes[0];
    // CRM-105: único paso a ganado (ganar, mover o editar la etapa); va antes que los datos que falten.
    if (target?.kind === "won" && needsApproval(quote, actor)) throw new ConflictException(APPROVAL_REQUIRED);
    this.rejectPending(pending);
    if (!target) return;
    const reason = input.reason?.trim() || null;
    if (target.kind === "lost") {
      const lossDetail = input.lossDetail ?? null;
      const followUp = input.followUp;
      if (followUp && ecuadorToday(followUp.dueAt) < ecuadorToday())
        throw new BadRequestException("El seguimiento debe ser de hoy en adelante.");
      await tx.deal.update({
        where: { id },
        data: {
          status: "LOST",
          closedAt: ecuadorToday(),
          lossReason: input.lossReason,
          lossDetail,
        },
      });
      // Perdido es recuperable: conserva propuesta y actividades, y el seguimiento queda pendiente.
      if (followUp)
        await tx.activity.create({
          data: {
            ...followUp,
            dealId: id,
            contactId: deal.contactId,
            companyId: deal.companyId,
            assigneeId: actor.id,
            createdById: actor.id,
          },
        });
      await this.audit(tx, id, "LOST", actor.id, {
        lossReason: input.lossReason ?? null,
        lossDetail,
        followUpAt: followUp ? ecuadorToday(followUp.dueAt).toISOString() : null,
      });
      return;
    }
    if (target.kind === "rejected") {
      const lossDetail = input.lossDetail ?? null;
      await tx.deal.update({
        where: { id },
        data: {
          status: "REJECTED",
          closedAt: ecuadorToday(),
          lossReason: input.lossReason,
          lossDetail,
        },
      });
      // Rechazar invalida el proceso: la propuesta vigente queda rechazada y las actividades pendientes, canceladas.
      const quotes = await this.liveQuotes(tx, id);
      if (quotes.length)
        await tx.quote.updateMany({
          where: { id: { in: quotes.map((quote) => quote.id) } },
          data: { status: "REJECTED" },
        });
      const cancelled = await tx.activity.updateMany({
        where: { dealId: id, status: "PENDING" },
        data: { status: "CANCELLED" },
      });
      await this.audit(tx, id, "REJECTED", actor.id, {
        lossReason: input.lossReason ?? null,
        lossDetail,
        from: deal.status,
        quotes: quotes.map((quote) => quote.number),
        cancelledActivities: cancelled.count,
      });
      return;
    }
    if (target.kind === "won") {
      // pendingChecks ya exigió la fecha real (CLOSED_AT) y la propuesta aceptada (ACCEPTANCE).
      const closedAt = toDay(input.closedAt ?? ecuadorToday());
      const stageId = target.stage?.id ?? deal.stageId;
      // Contingencia: si cierra un ADMIN sin aprobación previa, su cierre la concede y queda registrada.
      const approval =
        quote?.approvalStatus === "APPROVED"
          ? { by: quote.approvedBy?.name ?? null, at: quote.approvedAt }
          : quote && {
              by: await this.userName(tx, actor.id),
              at: await this.recordApproval(tx, id, quote, actor.id, null),
            };
      await tx.deal.update({
        where: { id },
        data: {
          status: "WON",
          closedAt,
          lossReason: null,
          lossDetail: null,
          stageId,
        },
      });
      if (stageId !== deal.stageId)
        await this.recordMove(tx, id, deal.stageId, stageId, actor.id, reason);
      // pendingChecks exigió paymentConfirmed === true (P8): la respuesta queda aquí, no en el negocio.
      await this.audit(tx, id, "WON", actor.id, {
        quoteNumber: quote?.number ?? null,
        closedAt: closedAt.toISOString(),
        paymentConfirmed: true,
        approvedBy: approval?.by ?? null,
        approvedAt: approval?.at?.toISOString() ?? null,
      });
      return;
    }
    const stage = target.stage;
    const reopening = deal.status !== "OPEN";
    await tx.deal.update({
      where: { id },
      data: {
        stageId: stage.id,
        pipelineId: stage.pipelineId,
        ...(reopening && {
          status: "OPEN",
          closedAt: null,
          lossReason: null,
          lossDetail: null,
        }),
      },
    });
    if (stage.id !== deal.stageId)
      await this.recordMove(tx, id, deal.stageId, stage.id, actor.id, reason);
    if (reopening)
      await this.audit(tx, id, "REOPENED", actor.id, {
        from: deal.status,
        reason,
      });
  }
  /** Etapa a la que vuelve un ganado al reabrirse: de donde vino o la última abierta del pipeline. */
  private async originStage(
    tx: Tx,
    deal: Pick<GateDeal, "id" | "stageId" | "pipelineId">,
  ) {
    const last = await tx.dealStageHistory.findFirst({
      where: {
        dealId: deal.id,
        toStageId: deal.stageId,
        fromStage: {
          is: { pipelineId: deal.pipelineId, probability: { lt: 100 } },
        },
      },
      orderBy: [{ changedAt: "desc" }, { id: "desc" }],
    });
    if (last?.fromStageId) return last.fromStageId;
    const open = await tx.stage.findFirst({
      where: { pipelineId: deal.pipelineId, probability: { lt: 100 } },
      orderBy: { position: "desc" },
    });
    return open?.id ?? deal.stageId;
  }
  private recordMove(
    tx: Tx,
    dealId: string,
    fromStageId: string | null,
    toStageId: string,
    actorId: string,
    reason: string | null = null,
  ) {
    return tx.dealStageHistory.create({
      data: { dealId, fromStageId, toStageId, changedById: actorId, reason },
    });
  }
  private audit(
    tx: Tx,
    dealId: string,
    action:
      | "WON"
      | "LOST"
      | "REJECTED"
      | "REOPENED"
      | "QUOTE_SENT"
      | "QUOTE_ACCEPTED"
      | "QUOTE_REJECTED"
      | "QUOTE_SUPERSEDED"
      | "DEAL_WIN_APPROVAL_REQUESTED"
      | "DEAL_WIN_APPROVED"
      | "DEAL_WIN_APPROVAL_REJECTED"
      | "DEAL_WIN_APPROVAL_INVALIDATED"
      | "PAYMENT_ADDED"
      | "PAYMENT_DELETED"
      | "UPDATED",
    userId: string,
    changes: Prisma.InputJsonObject,
  ) {
    return tx.auditLog.create({
      data: { action, entityType: "Deal", entityId: dealId, changes, userId },
    });
  }
  private async userName(tx: Tx, id: string) {
    return (await tx.user.findUnique({ where: { id }, select: { name: true } }))?.name ?? null;
  }
  private async requireStage(tx: Tx, id: string, pipelineId: string) {
    const stage = await tx.stage.findUnique({ where: { id } });
    if (stage?.pipelineId !== pipelineId)
      throw new BadRequestException(
        "La etapa no pertenece al pipeline indicado.",
      );
    return stage;
  }
  private async requireOwner(tx: Tx, id: string | null) {
    if (
      !id ||
      !(await tx.user.findFirst({
        where: { id, active: true, activatedAt: { not: null } },
      }))
    )
      throw new BadRequestException("Elige un responsable activo.");
  }
  private async write<T>(operation: (tx: Tx) => Promise<T>): Promise<T> {
    try {
      const result = await this.prisma.$transaction(operation, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        timeout: 15000, // ganar encadena ~10 consultas: con los 5 s por defecto caduca contra Neon
      });
      this.cache.deletePrefix("analytics:");
      this.cache.deletePrefix("catalog:");
      return result;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === "P2002" && String(error.meta?.target).includes("requestKey"))
          throw new ConflictException("La clave de petición ya fue procesada.");
        if (error.code === "P2002" && String(error.meta?.target).toLowerCase().includes("code"))
          throw new ConflictException("Ya existe un producto con ese código.");
        if (error.code === "P2002")
          throw new ConflictException(
            "Esa posicion ya esta ocupada. Elige otra posicion.",
          );
        if (error.code === "P2003")
          throw new ConflictException(
            "Una de las referencias ya no existe o tiene registros relacionados. Actualiza la pagina.",
          );
        if (error.code === "P2025")
          throw new NotFoundException("El registro ya no existe.");
        if (error.code === "P2034")
          throw new ConflictException(
            "Otra persona modifico estos datos. Actualiza e intenta de nuevo.",
          );
        // La transacción pasó los 15 s (picos de latencia contra Neon): Prisma ya la revirtió.
        if (error.code === "P2028")
          throw new ServiceUnavailableException(
            "El servidor tardó demasiado; no se guardó nada. Intenta de nuevo.",
          );
      }
      throw error;
    }
  }
}
