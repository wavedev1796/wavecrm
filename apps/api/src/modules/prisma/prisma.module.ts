import { Global, Module } from '@nestjs/common';
import { PrismaService } from './prisma.service';
import { ApiCacheService, CACHE_STORE, MemoryCacheStore } from '../cache/api-cache.service';

@Global()
@Module({ providers: [PrismaService, MemoryCacheStore, { provide: CACHE_STORE, useExisting: MemoryCacheStore }, ApiCacheService], exports: [PrismaService, ApiCacheService] })
export class PrismaModule {}

