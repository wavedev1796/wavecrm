import {
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "@wave/database";
import { ownerScope, type Actor } from "../pipeline/pipeline.service";
import { PrismaService } from "../prisma/prisma.service";
import {
  CreateCompanyDto,
  ListCompaniesDto,
  UpdateCompanyDto,
} from "./companies.dto";

const companyInclude = {
  owner: { select: { id: true, name: true, email: true } },
  _count: { select: { contacts: true } },
} satisfies Prisma.CompanyInclude;

/** CRM-105: la ficha es de todos, pero un VENDEDOR ve en ella solo sus negocios. */
const companyDetailInclude = (actor: Actor) => ({
  ...companyInclude,
  contacts: {
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      phone: true,
      position: true,
      tags: true,
    },
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
  },
  deals: {
    where: ownerScope(actor),
    select: {
      id: true,
      title: true,
      value: true,
      currency: true,
      status: true,
      expectedClose: true,
      closedAt: true,
      lossReason: true,
      stage: { select: { id: true, name: true, color: true } },
      // P13 (revisión 2026-10-31): la ficha agrupa los productos de los negocios ganados.
      items: { select: { description: true, quantity: true } },
      // Recorrido: el último movimiento de etapa del negocio.
      stageHistory: {
        select: {
          changedAt: true,
          fromStage: { select: { name: true } },
          toStage: { select: { name: true } },
        },
        orderBy: [{ changedAt: "desc" }, { id: "desc" }],
        take: 1,
      },
    },
    orderBy: { updatedAt: "desc" },
  },
}) satisfies Prisma.CompanyInclude;

@Injectable()
export class CompaniesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: ListCompaniesDto) {
    const where: Prisma.CompanyWhereInput = {
      ...(query.search && {
        OR: [
          { name: { contains: query.search, mode: "insensitive" } },
          { legalName: { contains: query.search, mode: "insensitive" } },
          { taxId: { contains: query.search } },
        ],
      }),
      ...(query.province && { province: query.province }),
      ...(query.tag && { tags: { has: query.tag } }),
      ...(query.ownerId && { ownerId: query.ownerId }),
    };
    const skip = (query.page - 1) * query.limit;
    const [companies, total] = await this.prisma.$transaction([
      this.prisma.company.findMany({
        where,
        include: companyInclude,
        orderBy: [{ name: "asc" }, { id: "asc" }],
        skip,
        take: query.limit,
      }),
      this.prisma.company.count({ where }),
    ]);
    return {
      data: companies,
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
      },
    };
  }

  async findOne(id: string, actor: Actor) {
    const [company, history] = await this.prisma.$transaction([
      this.prisma.company.findUnique({
        where: { id },
        include: companyDetailInclude(actor),
      }),
      this.prisma.auditLog.findMany({
        where: { entityType: "Company", entityId: id },
        select: {
          id: true,
          action: true,
          changes: true,
          createdAt: true,
          user: { select: { id: true, name: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 30,
      }),
    ]);
    if (!company) throw new NotFoundException("Empresa no encontrada.");
    return { ...company, history };
  }

  async create(dto: CreateCompanyDto, actorId: string) {
    try {
      return await this.prisma.$transaction(async (transaction) => {
        const company = await transaction.company.create({
          data: {
            ...dto,
            ownerId: dto.ownerId === undefined ? actorId : dto.ownerId,
          },
          include: companyInclude,
        });
        await transaction.auditLog.create({
          data: {
            action: "CREATE",
            entityType: "Company",
            entityId: company.id,
            changes: { fields: Object.keys(dto) },
            userId: actorId,
          },
        });
        return company;
      });
    } catch (error) {
      this.translateWriteError(error);
    }
  }

  async update(id: string, dto: UpdateCompanyDto, actorId: string) {
    await this.requireCompany(id);
    try {
      return await this.prisma.$transaction(async (transaction) => {
        const company = await transaction.company.update({
          where: { id },
          data: dto,
          include: companyInclude,
        });
        await transaction.auditLog.create({
          data: {
            action: "UPDATE",
            entityType: "Company",
            entityId: id,
            changes: { fields: Object.keys(dto) },
            userId: actorId,
          },
        });
        return company;
      });
    } catch (error) {
      this.translateWriteError(error);
    }
  }

  async remove(id: string) {
    await this.requireCompany(id);
    await this.prisma.company.delete({ where: { id } });
  }

  private async requireCompany(id: string) {
    const company = await this.prisma.company.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!company) throw new NotFoundException("Empresa no encontrada.");
    return company;
  }

  private translateWriteError(error: unknown): never {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      throw new ConflictException("Ya existe una empresa con ese RUC.");
    }
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2003"
    ) {
      throw new NotFoundException("El responsable indicado no existe.");
    }
    throw error;
  }
}
