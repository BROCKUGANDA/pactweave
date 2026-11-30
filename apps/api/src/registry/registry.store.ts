/**
 * Registry store abstraction — placeholder for the Postgres adapter.
 *
 * Today this is an in-memory implementation (state is lost on restart). The
 * interface is stable so a Postgres-backed adapter can be swapped in without
 * changing controller contracts (see infra/sql/001_init.sql).
 */
export interface AgentProvider {
  identity: unknown;
  capability: unknown;
}

export interface RegistryStore {
  // missions
  createMission(mission: unknown): Promise<void>;
  getMission(id: string): Promise<unknown | undefined>;
  listMissions(): Promise<unknown[]>;
  // offers
  addOffer(missionId: string, offer: unknown): Promise<void>;
  getOffers(missionId: string): Promise<unknown[]>;
  // anchors
  enqueueAnchor(entry: unknown): Promise<void>;
  listAnchors(): Promise<unknown[]>;
  // discovery inputs
  providers(): Promise<readonly unknown[]>;
  events(): Promise<readonly unknown[]>;
}

export class InMemoryRegistryStore implements RegistryStore {
  private missions = new Map<string, unknown>();
  private offers = new Map<string, unknown[]>();
  private anchors: unknown[] = [];

  async createMission(mission: unknown): Promise<void> {
    const m = mission as { id: string };
    this.missions.set(m.id, mission);
  }
  async getMission(id: string): Promise<unknown | undefined> {
    return this.missions.get(id);
  }
  async listMissions(): Promise<unknown[]> {
    return [...this.missions.values()];
  }
  async addOffer(missionId: string, offer: unknown): Promise<void> {
    const list = this.offers.get(missionId) ?? [];
    list.push(offer);
    this.offers.set(missionId, list);
  }
  async getOffers(missionId: string): Promise<unknown[]> {
    return this.offers.get(missionId) ?? [];
  }
  async enqueueAnchor(entry: unknown): Promise<void> {
    this.anchors.push(entry);
  }
  async listAnchors(): Promise<unknown[]> {
    return this.anchors;
  }
  async providers(): Promise<readonly unknown[]> {
    return [];
  }
  async events(): Promise<readonly unknown[]> {
    return [];
  }
}