import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from "@nestjs/common";
import { Prisma } from "@wave/database";
import {
  ESTADO_FACTURA,
  ESTADO_NEGOCIO,
  MOTIVO_CIERRE,
  type BillingStatus,
  type DealStatus,
  type LossReason,
} from "@wave/shared";
import type { JwtPayload } from "../auth/auth.service";
import { PrismaService } from "../prisma/prisma.service";
import { dealTotals } from "../pipeline/deal-rules";
import { ApiCacheService } from "../cache/api-cache.service";
import type {
  AnalyticsQueryDto,
  GoalQueryDto,
  ReportQueryDto,
  UpsertGoalDto,
} from "./analytics.dto";

const OFFSET = 5 * 60 * 60 * 1000;
const dayStart = (day: string) => {
  const parsed = new Date(`${day}T00:00:00.000Z`);
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== day
  )
    throw new BadRequestException(
      "La fecha debe existir y usar formato YYYY-MM-DD.",
    );
  return new Date(parsed.getTime() + OFFSET);
};
const interval = (from?: string, to?: string) => {
  const start = from ? dayStart(from) : undefined;
  const end = to ? new Date(dayStart(to).getTime() + 86_400_000) : undefined;
  if (start && end && start >= end)
    throw new BadRequestException(
      "La fecha inicial debe ser anterior o igual a la final.",
    );
  return { start, end };
};
const dec = (value: Prisma.Decimal.Value) => new Prisma.Decimal(value);
const money = (value: Prisma.Decimal) => value.toFixed(2);
const empty = () => new Prisma.Decimal(0);
const dealMoney = (deal: any) =>
  deal.items.length
    ? dealTotals(deal.items)
    : { subtotal: dec(deal.value ?? 0), tax: empty(), total: dec(deal.value ?? 0) };
const closedDate = (deal: any) => deal.closedAt ?? deal.updatedAt;
const inRange = (date: Date, range: { start?: Date; end?: Date }) =>
  (!range.start || date >= range.start) && (!range.end || date < range.end);

// CRM-34: reportes tabulares. Pantalla, CSV y PDF leen la misma tabla, así lo exportado es lo visible.
export const MAX_REPORT_ROWS = 5000;
const REPORTS = {
  negocios: "Negocios del periodo",
  cierres: "Ganados y perdidos",
  vendedores: "Rendimiento por vendedor",
} as const;
type ReportType = keyof typeof REPORTS;
type Cell = string | number | null;
export type ReportTable = {
  type: ReportType;
  title: string;
  filters: string[];
  generatedAt: string;
  timezone: "America/Guayaquil";
  columns: { label: string; kind?: "money" | "number" | "percent" }[];
  rows: Cell[][];
  totals: Cell[][];
};
const ecuadorDay = (date: Date) =>
  new Date(date.getTime() - OFFSET).toISOString().slice(0, 10);
const generatedAt = () =>
  new Intl.DateTimeFormat("es-EC", {
    timeZone: "America/Guayaquil",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date());
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const percent = (part: number, whole: number) =>
  whole ? Number(((part / whole) * 100).toFixed(2)) : null;
const client = (deal: any) =>
  [
    deal.contact && `${deal.contact.firstName} ${deal.contact.lastName}`,
    deal.company?.name,
  ]
    .filter(Boolean)
    .join(" · ") || null;
const billingLabel = (deal: any) => {
  const statuses = deal.quotes
    .map((q: any) => q.billing?.status)
    .filter(Boolean) as BillingStatus[];
  const status = statuses.includes("AUTHORIZED") ? "AUTHORIZED" : statuses[0];
  return status ? ESTADO_FACTURA[status] : "Sin factura";
};
const lossLabel = (deal: any) =>
  deal.status === "LOST"
    ? [
        deal.lossReason ? MOTIVO_CIERRE[deal.lossReason as LossReason] : "Sin motivo",
        deal.lossDetail,
      ]
        .filter(Boolean)
        .join(" — ")
    : null;

@Injectable()
export class AnalyticsService {
  private readonly analyticsTtlMs = 45_000;
  constructor(private readonly prisma: PrismaService, @Optional() private readonly cache = new ApiCacheService()) {}

  private cached<T>(name: string, query: object, user: JwtPayload, load: () => Promise<T>) {
    const key = `analytics:${name}:${user.role}:${user.sub}:${JSON.stringify(query)}`;
    return this.cache.getOrSet(key, this.analyticsTtlMs, load);
  }

  private scope(query: AnalyticsQueryDto, user: JwtPayload) {
    if (user.role === "VENDEDOR" && query.ownerId && query.ownerId !== user.sub)
      throw new ForbiddenException(
        "Solo puedes consultar tus propios negocios.",
      );
    return {
      ...(user.role === "VENDEDOR"
        ? { ownerId: user.sub }
        : query.ownerId
          ? { ownerId: query.ownerId }
          : {}),
      ...(query.pipelineId ? { pipelineId: query.pipelineId } : {}),
      ...(query.channel ? { channel: query.channel } : {}),
      ...(query.priority ? { priority: query.priority } : {}),
    };
  }

  private async deals(query: AnalyticsQueryDto, user: JwtPayload, extra: Prisma.DealWhereInput = {}) {
    const scope = this.scope(query, user);
    return this.prisma.deal.findMany({
      where: { ...scope, ...extra },
      include: {
        stage: {
          select: { id: true, name: true, position: true, probability: true },
        },
        owner: { select: { id: true, name: true, role: true, active: true } },
        contact: { select: { firstName: true, lastName: true } },
        company: { select: { name: true } },
        items: {
          select: {
            quantity: true,
            unitPrice: true,
            taxRate: true,
            discountRate: true,
          },
        },
        quotes: { select: { billing: { select: { status: true } } } },
      },
    });
  }

  private ranged(deals: any[], query: AnalyticsQueryDto) {
    const range = interval(query.from, query.to);
    const opened = deals.filter(
      (d) => d.status === "OPEN" && inRange(d.createdAt, range),
    );
    const won = deals.filter(
      (d) => d.status === "WON" && inRange(closedDate(d), range),
    );
    const lost = deals.filter(
      (d) => d.status === "LOST" && inRange(closedDate(d), range),
    );
    const rejected = deals.filter(
      (d) => d.status === "REJECTED" && inRange(closedDate(d), range),
    );
    return { opened, won, lost, rejected, range };
  }

  private sums(deals: any[]) {
    return deals.reduce(
      (sum, deal) => {
        const amount = dealMoney(deal);
        return {
          subtotal: sum.subtotal.plus(amount.subtotal),
          total: sum.total.plus(amount.total),
        };
      },
      { subtotal: empty(), total: empty() },
    );
  }

  summary(query: AnalyticsQueryDto, user: JwtPayload) {
    return this.cached("summary", query, user, () => this.summaryData(query, user));
  }
  private async summaryData(query: AnalyticsQueryDto, user: JwtPayload) {
    const { opened, won, lost, rejected } = this.ranged(
      await this.deals(query, user),
      query,
    );
    const invoiced = won.filter((d) =>
      d.quotes.some((q: any) => q.billing?.status === "AUTHORIZED"),
    );
    const openSum = this.sums(opened);
    const wonSum = this.sums(won);
    const invoiceSum = this.sums(invoiced);
    const channelGroups = new Map<string, { channel: string; count: number; subtotal: Prisma.Decimal }>();
    for (const deal of won) {
      const key = deal.channel ?? "SIN_CANAL";
      const row = channelGroups.get(key) ?? { channel: key, count: 0, subtotal: empty() };
      row.count++;
      row.subtotal = row.subtotal.plus(dealMoney(deal).subtotal);
      channelGroups.set(key, row);
    }
    const denominator = won.length + lost.length;
    return {
      openDealsCount: opened.length,
      openSubtotal: money(openSum.subtotal),
      openTotalWithTax: money(openSum.total),
      wonCount: won.length,
      wonSubtotal: money(wonSum.subtotal),
      wonTotalWithTax: money(wonSum.total),
      lostCount: lost.length,
      lostSubtotal: money(this.sums(lost).subtotal),
      rejectedCount: rejected.length,
      invoicedCount: invoiced.length,
      invoicedSubtotal: money(invoiceSum.subtotal),
      byChannel: [...channelGroups.values()].sort((a, b) => a.channel.localeCompare(b.channel)).map((row) => ({ channel: row.channel, count: row.count, wonSubtotal: money(row.subtotal) })),
      winRate: denominator ? won.length / denominator : null,
      currency: "USD",
      timezone: "America/Guayaquil",
      glossary: {
        open: "Negocios con status OPEN, creados entre from y to (createdAt); pipeline actual.",
        won: "Negocios actualmente WON, cerrados entre from y to (closedAt; fallback updatedAt).",
        lost: "Negocios actualmente LOST, cerrados entre from y to (closedAt; fallback updatedAt).",
        rejected:
          "Negocios actualmente REJECTED, fecha de cierre (closedAt; fallback updatedAt).",
        invoiced:
          "Negocios actualmente WON con al menos un BillingHandoff AUTHORIZED y fecha de cierre en el periodo.",
        amounts:
          "Subtotal sin IVA se calcula desde DealItem; si no hay líneas, se usa Deal.value. TotalWithTax suma el IVA redondeado por tarifa.",
      },
    };
  }

  funnel(query: AnalyticsQueryDto, user: JwtPayload) {
    return this.cached("funnel", query, user, () => this.funnelData(query, user));
  }
  private async funnelData(query: AnalyticsQueryDto, user: JwtPayload) {
    const { opened } = this.ranged(await this.deals(query, user), query);
    const grouped = new Map<string, any>();
    for (const deal of opened) {
      const row = grouped.get(deal.stageId) ?? {
        stageId: deal.stageId,
        stage: deal.stage.name,
        position: deal.stage.position,
        probability: deal.stage.probability,
        count: 0,
        subtotal: empty(),
        totalWithTax: empty(),
      };
      const amount = dealMoney(deal);
      row.count++;
      row.subtotal = row.subtotal.plus(amount.subtotal);
      row.totalWithTax = row.totalWithTax.plus(amount.total);
      grouped.set(deal.stageId, row);
    }
    return [...grouped.values()]
      .sort((a, b) => a.position - b.position)
      .map((r) => ({
        ...r,
        subtotal: money(r.subtotal),
        totalWithTax: money(r.totalWithTax),
      }));
  }

  losses(query: AnalyticsQueryDto, user: JwtPayload) {
    return this.cached("losses", query, user, () => this.lossesData(query, user));
  }
  private async lossesData(query: AnalyticsQueryDto, user: JwtPayload) {
    const { lost } = this.ranged(await this.deals(query, user), query);
    const grouped = new Map<string, any>();
    for (const deal of lost) {
      const key = deal.lossReason ?? "SIN_MOTIVO";
      const row = grouped.get(key) ?? {
        lossReason: key,
        count: 0,
        subtotal: empty(),
      };
      row.count++;
      row.subtotal = row.subtotal.plus(dealMoney(deal).subtotal);
      grouped.set(key, row);
    }
    return [...grouped.values()]
      .sort((a, b) => b.count - a.count)
      .map((row) => ({
        lossReason: row.lossReason,
        count: row.count,
        subtotal: money(row.subtotal),
        percent: lost.length ? (row.count / lost.length) * 100 : 0,
      }));
  }

  byOwner(query: AnalyticsQueryDto, user: JwtPayload) {
    return this.cached("by-owner", query, user, () => this.byOwnerData(query, user));
  }
  private async byOwnerData(query: AnalyticsQueryDto, user: JwtPayload, extra?: Prisma.DealWhereInput) {
    const data = this.ranged(await this.deals(query, user, extra), query);
    const owners =
      user.role === "ADMIN"
        ? await this.prisma.user.findMany({
            where: { active: true, role: "VENDEDOR" },
            select: { id: true, name: true },
          })
        : await this.prisma.user.findMany({
            where: { id: user.sub },
            select: { id: true, name: true },
          });
    const sameMonth = Boolean(
      query.from && query.to && query.from.slice(0, 7) === query.to.slice(0, 7),
    );
    const goals = sameMonth
      ? await this.prisma.salesGoal.findMany({
          where: {
            year: Number(query.from!.slice(0, 4)),
            month: Number(query.from!.slice(5, 7)),
          },
        })
      : [];
    return owners.map((owner: any) => {
      const rows = data.opened.filter((d) => d.ownerId === owner.id);
      const wins = data.won.filter((d) => d.ownerId === owner.id);
      const losses = data.lost.filter((d) => d.ownerId === owner.id);
      const denom = wins.length + losses.length;
      const goal = goals.find((g: any) => g.userId === owner.id);
      const sum = this.sums(wins);
      return {
        ownerId: owner.id,
        owner: owner.name,
        openCount: rows.length,
        wonCount: wins.length,
        lostCount: losses.length,
        winRate: denom ? wins.length / denom : null,
        wonSubtotal: money(sum.subtotal),
        goalAmount: goal ? goal.amount.toFixed(2) : null,
        goalProgressPercent:
          goal && Number(goal.amount) > 0
            ? Number(sum.subtotal.dividedBy(goal.amount).times(100).toFixed(2))
            : null,
      };
    });
  }

  /** CRM-34. Sin caché: la fecha de generación es parte del reporte. */
  async report(
    type: string,
    query: ReportQueryDto,
    user: JwtPayload,
  ): Promise<ReportTable> {
    if (!Object.hasOwn(REPORTS, type))
      throw new NotFoundException("El reporte no existe.");
    const kind = type as ReportType;
    const table =
      kind === "vendedores"
        ? await this.sellerTable(query, user)
        : await this.dealTable(kind, query, user);
    const ownerId = user.role === "VENDEDOR" ? user.sub : query.ownerId;
    const owner = ownerId
      ? await this.prisma.user.findUnique({
          where: { id: ownerId },
          select: { name: true },
        })
      : null;
    const filters = [
      `Periodo: ${query.from} a ${query.to}`,
      `Vendedor: ${owner?.name ?? (ownerId ? "Desconocido" : "Todo el equipo")}`,
    ];
    if (kind !== "vendedores")
      filters.push(
        `Estado: ${query.status ? ESTADO_NEGOCIO[query.status] : "Todos"}`,
      );
    return {
      type: kind,
      title: REPORTS[kind],
      filters,
      generatedAt: generatedAt(),
      timezone: "America/Guayaquil",
      ...table,
    };
  }

  /** El mismo corte que `ranged()`, pero en la base: el reporte no carga negocios fuera de su periodo. */
  private reportWhere(query: ReportQueryDto, statuses: DealStatus[]): Prisma.DealWhereInput {
    const { start, end } = interval(query.from, query.to);
    const between = { gte: start, lt: end };
    return {
      OR: statuses.map((status) =>
        status === "OPEN"
          ? { status, createdAt: between }
          : { status, OR: [{ closedAt: between }, { closedAt: null, updatedAt: between }] },
      ),
    };
  }

  private async dealTable(
    kind: "negocios" | "cierres",
    query: ReportQueryDto,
    user: JwtPayload,
  ) {
    const statuses: DealStatus[] =
      kind === "negocios" ? ["OPEN", "WON", "LOST", "REJECTED"] : ["WON", "LOST"];
    const where = this.reportWhere(
      query,
      statuses.filter((status) => !query.status || status === query.status),
    );
    // Se cuenta antes de cargar: un reporte que supera el límite no llega a memoria.
    const count = await this.prisma.deal.count({ where: { ...this.scope(query, user), ...where } });
    if (count > MAX_REPORT_ROWS)
      throw new BadRequestException(
        `El reporte tiene ${count} filas y el máximo es ${MAX_REPORT_ROWS}. Acota el periodo o los filtros.`,
      );
    const { opened, won, lost, rejected } = this.ranged(
      await this.deals(query, user, where),
      query,
    );
    const pool =
      kind === "negocios" ? [...opened, ...won, ...lost, ...rejected] : [...won, ...lost];
    const when = (d: any) =>
      (d.status === "OPEN" ? d.createdAt : closedDate(d)).getTime();
    const deals = pool
      .filter((d) => !query.status || d.status === query.status)
      .sort((a, b) => when(b) - when(a));
    const label = (d: any) => ESTADO_NEGOCIO[d.status as DealStatus];
    const owner = (d: any) => d.owner?.name ?? "Sin responsable";
    const closed = (d: any) => (d.status === "OPEN" ? null : ecuadorDay(closedDate(d)));
    const all = this.sums(deals);
    if (kind === "negocios") {
      const tax = deals.reduce((sum, d) => sum.plus(dealMoney(d).tax), empty());
      return {
        columns: [
          { label: "Negocio" },
          { label: "Cliente / empresa" },
          { label: "Etapa" },
          { label: "Estado" },
          { label: "Responsable" },
          { label: "Fecha de cierre" },
          { label: "Subtotal", kind: "money" as const },
          { label: "IVA", kind: "money" as const },
          { label: "Total", kind: "money" as const },
          { label: "Wave Billing" },
        ],
        rows: deals.map((d) => {
          const m = dealMoney(d);
          return [
            d.title,
            client(d),
            d.stage.name,
            label(d),
            owner(d),
            closed(d),
            money(m.subtotal),
            money(m.tax),
            money(m.total),
            billingLabel(d),
          ];
        }),
        totals: [
          [
            `Total · ${plural(deals.length, "negocio", "negocios")}`,
            null, null, null, null, null,
            money(all.subtotal),
            money(tax),
            money(all.total),
            null,
          ],
        ],
      };
    }
    const wins = deals.filter((d) => d.status === "WON");
    const losses = deals.filter((d) => d.status === "LOST");
    const total = (name: string, rows: any[]) => {
      const sum = this.sums(rows);
      return [name, null, null, null, null, null, money(sum.subtotal), money(sum.total)];
    };
    // Con un solo estado la tasa sería siempre 0 o 100 %: se omite.
    const rate = query.status ? null : percent(wins.length, deals.length);
    return {
      columns: [
        { label: "Negocio" },
        { label: "Cliente / empresa" },
        { label: "Resultado" },
        { label: "Responsable" },
        { label: "Fecha de cierre" },
        { label: "Motivo de pérdida" },
        { label: "Subtotal", kind: "money" as const },
        { label: "Total con IVA", kind: "money" as const },
      ],
      rows: deals.map((d) => {
        const m = dealMoney(d);
        return [
          d.title,
          client(d),
          label(d),
          owner(d),
          closed(d),
          lossLabel(d),
          money(m.subtotal),
          money(m.total),
        ];
      }),
      totals: [
        total(`Ganados · ${wins.length}`, wins),
        total(`Perdidos · ${losses.length}`, losses),
        total(
          `Total · ${plural(deals.length, "cierre", "cierres")}${rate == null ? "" : ` · tasa de cierre ${rate} %`}`,
          deals,
        ),
      ],
    };
  }

  private async sellerTable(query: ReportQueryDto, user: JwtPayload) {
    const where = this.reportWhere(query, ["OPEN", "WON", "LOST"]);
    const rows = (await this.byOwnerData(query, user, where)).filter(
      (r) => user.role === "VENDEDOR" || !query.ownerId || r.ownerId === query.ownerId,
    );
    const sum = (pick: (r: (typeof rows)[number]) => Prisma.Decimal.Value | null) =>
      rows.reduce((acc, r) => acc.plus(pick(r) ?? 0), empty());
    const count = (pick: (r: (typeof rows)[number]) => number) =>
      rows.reduce((acc, r) => acc + pick(r), 0);
    const won = count((r) => r.wonCount);
    const lost = count((r) => r.lostCount);
    const wonSubtotal = sum((r) => r.wonSubtotal);
    const goals = sum((r) => r.goalAmount);
    const withGoal = rows.some((r) => r.goalAmount != null);
    return {
      columns: [
        { label: "Vendedor" },
        { label: "Abiertos", kind: "number" as const },
        { label: "Ganados", kind: "number" as const },
        { label: "Perdidos", kind: "number" as const },
        { label: "Tasa de cierre", kind: "percent" as const },
        { label: "Subtotal ganado", kind: "money" as const },
        { label: "Meta mensual", kind: "money" as const },
        { label: "Cumplimiento", kind: "percent" as const },
      ],
      rows: rows.map((r) => [
        r.owner,
        r.openCount,
        r.wonCount,
        r.lostCount,
        percent(r.wonCount, r.wonCount + r.lostCount),
        r.wonSubtotal,
        r.goalAmount,
        r.goalProgressPercent,
      ]),
      totals: [
        [
          `Total · ${plural(rows.length, "vendedor", "vendedores")}`,
          count((r) => r.openCount),
          won,
          lost,
          percent(won, won + lost),
          money(wonSubtotal),
          withGoal ? money(goals) : null,
          withGoal && !goals.isZero()
            ? Number(wonSubtotal.dividedBy(goals).times(100).toFixed(2))
            : null,
        ],
      ],
    };
  }

  private period(query: GoalQueryDto) {
    const today = new Date(Date.now() - OFFSET);
    return {
      year: query.year ?? today.getUTCFullYear(),
      month: query.month ?? today.getUTCMonth() + 1,
    };
  }

  goals(query: GoalQueryDto, user: JwtPayload) {
    return this.cached("goals", query, user, () => this.goalsData(query, user));
  }
  private async goalsData(query: GoalQueryDto, user: JwtPayload) {
    const { year, month } = this.period(query);
    const start = new Date(Date.UTC(year, month - 1, 1) + OFFSET);
    const end = new Date(Date.UTC(year, month, 1) + OFFSET);
    const [people, goals, deals] = await Promise.all([
      user.role === "ADMIN"
        ? this.prisma.user.findMany({
            where: { active: true, role: "VENDEDOR" },
            select: { id: true, name: true },
          })
        : this.prisma.user.findMany({
            where: { id: user.sub },
            select: { id: true, name: true },
          }),
      this.prisma.salesGoal.findMany({ where: { year, month } }),
      this.prisma.deal.findMany({
        where: {
          status: "WON",
          closedAt: { gte: start, lt: end },
          ...(user.role === "VENDEDOR" ? { ownerId: user.sub } : {}),
        },
        include: {
          items: {
            select: {
              quantity: true,
              unitPrice: true,
              taxRate: true,
              discountRate: true,
            },
          },
        },
      }),
    ]);
    const rows = people.map((person: any) => {
      const earned = deals
        .filter((d) => d.ownerId === person.id)
        .reduce((sum, d) => sum.plus(dealMoney(d).subtotal), empty());
      const goal = goals.find((g) => g.userId === person.id);
      return {
        userId: person.id,
        user: person.name,
        goalAmount: goal?.amount.toFixed(2) ?? null,
        wonSubtotal: money(earned),
        progressPercent:
          goal && Number(goal.amount) > 0
            ? Number(earned.dividedBy(goal.amount).times(100).toFixed(2))
            : null,
      };
    });
    const totalGoal = rows.reduce(
      (sum, row) => sum.plus(row.goalAmount ?? 0),
      empty(),
    );
    const totalWon = rows.reduce(
      (sum, row) => sum.plus(row.wonSubtotal),
      empty(),
    );
    return {
      year,
      month,
      rows,
      totalGoal: money(totalGoal),
      totalWonSubtotal: money(totalWon),
      totalProgressPercent: totalGoal.isZero()
        ? null
        : Number(totalWon.dividedBy(totalGoal).times(100).toFixed(2)),
    };
  }

  async upsertGoal(dto: UpsertGoalDto, user: JwtPayload) {
    if (user.role !== "ADMIN")
      throw new ForbiddenException("Solo ADMIN puede configurar metas.");
    if (
      typeof dto.amount !== "number" ||
      !Number.isFinite(dto.amount) ||
      dto.amount < 0
    )
      throw new BadRequestException(
        "La meta debe ser un monto mayor o igual a cero.",
      );
    const owner = await this.prisma.user.findFirst({
      where: { id: dto.userId, role: "VENDEDOR", active: true },
      select: { id: true },
    });
    if (!owner)
      throw new NotFoundException("El vendedor no existe o está inactivo.");
    const before = await this.prisma.salesGoal.findUnique({
      where: {
        userId_year_month: {
          userId: dto.userId,
          year: dto.year,
          month: dto.month,
        },
      },
    });
    const result = await this.prisma.$transaction(async (tx) => {
      const goal = await tx.salesGoal.upsert({
        where: {
          userId_year_month: {
            userId: dto.userId,
            year: dto.year,
            month: dto.month,
          },
        },
        update: { amount: dto.amount },
        create: {
          userId: dto.userId,
          year: dto.year,
          month: dto.month,
          amount: dto.amount,
          createdById: user.sub,
        },
      });
      await tx.auditLog.create({
        data: {
          action: before ? "UPDATED" : "CREATED",
          entityType: "SalesGoal",
          entityId: goal.id,
          userId: user.sub,
          changes: {
            userId: dto.userId,
            year: dto.year,
            month: dto.month,
            amount: {
              from: before?.amount.toFixed(2) ?? null,
              to: goal.amount.toFixed(2),
            },
          },
        },
      });
      return {
        id: goal.id,
        userId: goal.userId,
        year: goal.year,
        month: goal.month,
        amount: goal.amount.toFixed(2),
      };
    });
    this.cache.deletePrefix("analytics:");
    return result;
  }

  forecast(query: AnalyticsQueryDto, user: JwtPayload) {
    return this.cached("forecast", query, user, () => this.forecastData(query, user));
  }
  private async forecastData(query: AnalyticsQueryDto, user: JwtPayload) {
    const deals = await this.deals(query, user);
    const opened = deals.filter((d) => d.status === "OPEN");
    const grouped = new Map<string, any>();
    let open = empty(),
      weighted = empty();
    for (const d of opened) {
      const m = dealMoney(d);
      open = open.plus(m.subtotal);
      const contribution = m.subtotal.times(d.stage.probability).dividedBy(100);
      weighted = weighted.plus(contribution);
      const row = grouped.get(d.stageId) ?? {
        stageId: d.stageId,
        stage: d.stage.name,
        position: d.stage.position,
        probability: d.stage.probability,
        count: 0,
        openSubtotal: empty(),
        weightedForecast: empty(),
      };
      row.count++;
      row.openSubtotal = row.openSubtotal.plus(m.subtotal);
      row.weightedForecast = row.weightedForecast.plus(contribution);
      grouped.set(d.stageId, row);
    }
    const now = new Date(Date.now() - OFFSET);
    const start = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1) + OFFSET,
    );
    const end = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1) + OFFSET,
    );
    const wins = deals.filter(
      (d) => d.status === "WON" && inRange(closedDate(d), { start, end }),
    );
    return {
      openSubtotal: money(open),
      weightedForecast: money(weighted),
      wonMonthSubtotal: money(this.sums(wins).subtotal),
      currency: "USD",
      timezone: "America/Guayaquil",
      formula:
        "SUM(DealItem subtotal × Stage.probability / 100); fallback Deal.value if no items.",
      byStage: [...grouped.values()]
        .sort((a, b) => a.position - b.position)
        .map((r) => ({
          ...r,
          openSubtotal: money(r.openSubtotal),
          weightedForecast: money(r.weightedForecast),
        })),
    };
  }
}
