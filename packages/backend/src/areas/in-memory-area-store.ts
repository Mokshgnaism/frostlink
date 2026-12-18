// In-memory AreaStore for tests (CODING_GUIDELINES §2, Liskov).
import type { AreaId } from '@frostlink/shared';
import type { AreaRecord, AreaStore } from './area-record.ts';

export class InMemoryAreaStore implements AreaStore {
  readonly areas = new Map<AreaId, AreaRecord>();

  constructor(areas: AreaRecord[] = []) {
    for (const area of areas) this.areas.set(area.areaId, structuredClone(area));
  }

  get(areaId: AreaId): Promise<AreaRecord | null> {
    const area = this.areas.get(areaId);
    return Promise.resolve(area ? structuredClone(area) : null);
  }

  list(): Promise<AreaRecord[]> {
    return Promise.resolve([...this.areas.values()].map((area) => structuredClone(area)));
  }

  put(area: AreaRecord): Promise<void> {
    this.areas.set(area.areaId, structuredClone(area));
    return Promise.resolve();
  }
}
