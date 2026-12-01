import { Inject, Injectable, Optional } from "@nestjs/common";

type Entry<T> = { expiresAt: number; value: Promise<T> };
export const CACHE_STORE = Symbol("CACHE_STORE");

/** Contrato de almacenamiento: Redis puede reemplazar la implementación en otro entorno. */
export interface CacheStore {
  getOrSet<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T>;
  delete(key: string): void;
  deletePrefix(prefix: string): void;
}

/** Implementación local; las claves deben incluir el alcance de seguridad. */
@Injectable()
export class MemoryCacheStore implements CacheStore {
  private readonly entries = new Map<string, Entry<unknown>>();

  async getOrSet<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
    const current = this.entries.get(key) as Entry<T> | undefined;
    if (current && current.expiresAt > Date.now()) return current.value;
    if (current) this.entries.delete(key);
    const entry: Entry<T> = { expiresAt: Date.now() + ttlMs, value: Promise.resolve().then(load) };
    this.entries.set(key, entry);
    try {
      return await entry.value;
    } catch (error) {
      if (this.entries.get(key) === entry) this.entries.delete(key);
      throw error;
    }
  }

  delete(key: string) { this.entries.delete(key); }
  deletePrefix(prefix: string) {
    for (const key of this.entries.keys()) if (key.startsWith(prefix)) this.entries.delete(key);
  }
}

/** Servicio que consume la interfaz desacoplada, sin acoplar módulos a la memoria local. */
@Injectable()
export class ApiCacheService implements CacheStore {
  constructor(@Optional() @Inject(CACHE_STORE) private readonly store: CacheStore = new MemoryCacheStore()) {}
  getOrSet<T>(key: string, ttlMs: number, load: () => Promise<T>) { return this.store.getOrSet(key, ttlMs, load); }
  delete(key: string) { this.store.delete(key); }
  deletePrefix(prefix: string) { this.store.deletePrefix(prefix); }
}
