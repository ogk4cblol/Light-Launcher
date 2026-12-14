export type EditorSection =
  | 'saves'
  | 'overview'
  | 'finances'
  | 'world'
  | 'arsenal'
  | 'garage'
  | 'wardrobe'
  | 'completion'
  | 'trophies'
  | 'missions'
  | 'inspector'
  | 'console'
  | 'backups';

export type EditorSectionId = EditorSection;

export interface MoneyItem {
  inv: number;
  idx: number;
  kind: string;
  value: number;
  max: number;
  maxStacks?: number;
  spendable?: number;
  stuck?: number;
  boxMax?: number;
  stacks?: number;
  tier?: string;
  experimental?: boolean;
}

export interface EngineSlotSummary {
  file: string;
  inner: string;
  subtitle: string;
  label: string;
  mission?: string;
  pct?: number;
  savedAt?: string;
  autosave?: boolean;
  revision?: string;
  modified: boolean;
  items: MoneyItem[];
  changes: Array<{ kind?: string; label?: string; from?: unknown; to?: unknown; count?: number }>;
  sizeLimit?: number | null;
}

export type SlotSummary = EngineSlotSummary;

export interface XboxCloudSaveItem {
  container: string;
  slot?: string;
  title?: string;
  percent?: number;
  savedAt?: string;
  cloudAt?: string;
  replaced?: boolean;
}

export interface XboxCloudState {
  supported: boolean;
  experimental?: boolean;
  identity?: { gamertag?: string; xuid?: string; account?: string } | null;
  games?: Array<{ id: string; name: string }>;
  connected?: boolean;
  batch?: string | null;
  folder?: string | null;
  backupFolder?: string | null;
  saves?: XboxCloudSaveItem[];
  restored?: boolean;
  editorActive?: boolean;
  keys?: boolean;
  transfer?: Record<string, unknown> | null;
  canRestore?: boolean;
  pending?: number;
  sent?: boolean;
}

export interface GarlicAuthState {
  signedIn: boolean;
  username?: string | null;
  stored?: boolean;
  refused?: boolean;
  signin?: {
    status: string;
    code?: string | null;
    link?: string | null;
    expiresIn?: number | null;
    error?: string | null;
    http?: number | null;
    detail?: string | null;
  };
}

export interface Ps5ConsoleInfo {
  host: string;
  name?: string;
  id?: string;
  model?: string;
  paired?: boolean;
  sameSubnet?: boolean | null;
}

export interface OwnPs5WorkerState {
  on?: boolean;
  host?: string;
  keyPort?: number;
  jobPort?: number;
  cryptPort?: number;
  use?: string;
  alone?: boolean;
}

export interface EngineState {
  loaded: boolean;
  source?: string;
  name?: string;
  slots: EngineSlotSummary[];
  paired?: boolean;
  pairingStatus?: string;
  job?: {
    id?: string | number;
    kind?: string | null;
    status?: string;
    stage?: string | null;
    elapsed?: number | null;
    stageElapsed?: number | null;
    error?: string | { code?: string; detail?: string } | null;
    detail?: string;
    log?: Array<string | { t?: number; m?: string }>;
  } | null;
  platform?: Record<string, unknown>;
  version?: string;
  selectionId?: string | number | null;
  localEdit?: boolean;
  xboxCloudSession?: string | null;
  hasSession?: boolean;
  readyToUpload?: boolean;
  xboxCloud?: XboxCloudState;
  garlic?: GarlicAuthState;
  console?: Ps5ConsoleInfo | null;
  users?: Array<{ id: string; name?: string; titles?: string[] }>;
  user?: { id: string; name?: string } | null;
  ownPs5?: OwnPs5WorkerState | null;
}

export interface AmmoItem {
  inv: number;
  idx: number;
  type: string;
  label: string;
  value: number;
  full: number;
  max: number;
}

export interface WeaponItem {
  inv: number;
  id: string;
  name: string;
  label: string;
  kind: string;
}

export interface GunsOfferItem {
  id: string;
  name: string;
  label: string;
  kind: string;
  owned?: boolean;
  experimental?: boolean;
  rows?: number;
}

export interface GunsCharData {
  key: 'lucia' | 'jason';
  name: string;
  problem?: string | null;
  offered: GunsOfferItem[];
  experimental?: GunsOfferItem[];
}

export interface ConsumableItem {
  id: string;
  key: string;
  name: string;
  label?: string;
  value?: number;
  max?: number;
}

export interface MissingAmmoItem {
  id: string;
  type: string;
  name: string;
  label: string;
}

export interface SlotDetailData {
  file: string;
  featured: Array<{
    id: string;
    category: string;
    label: string;
    help?: string;
    value?: unknown;
    group?: string;
    row?: number;
  }>;
  ammo: AmmoItem[];
  weapons: WeaponItem[];
  guns?: {
    characters?: GunsCharData[];
  } | null;
  consumables?: {
    characters?: Array<{
      key: 'lucia' | 'jason';
      name: string;
      consumables?: ConsumableItem[];
    }>;
  } | null;
  missingAmmo?: {
    characters?: Array<{
      key: 'lucia' | 'jason';
      name: string;
      missing?: MissingAmmoItem[];
    }>;
  } | null;
  modified: boolean;
}

export interface WorldData {
  clock?: { hour: number; minute: number; second: number; day: number; month: number; year: number };
  health?: number;
  healthMax?: number;
  armour?: number;
  armourMax?: number;
  player?: {
    characters?: Array<{
      key: 'lucia' | 'jason';
      name: string;
      meter?: number;
      skills?: number[];
      profile?: number;
      vest?: boolean;
    }>;
    skillNames?: string[];
    relationship?: number;
  } | null;
  levels?: {
    characters?: Array<{
      key: 'lucia' | 'jason';
      name: string;
      levels?: Record<string, { value: number; max: number; stat?: number }>;
    }>;
  } | null;
  growth?: {
    max?: number;
    characters?: Array<{
      key: 'lucia' | 'jason';
      name: string;
      capacities?: Record<string, { value: number; label: string; max: number }>;
    }>;
  } | null;
  fog?: {
    regions: number;
    known: number;
    missing: number;
    visited: number;
    visitedMissing: number;
    named: number;
    knownNamed: number;
  } | null;
  radio?: {
    stations?: Array<{ id: string; name: string; locked: number; talk?: boolean }>;
  } | null;
  news?: {
    articles: number;
    unread: number;
    canMarkRead?: boolean;
    problem?: string;
    risk?: string;
  } | null;
  contacts?: {
    contacts: number;
    onPhones: number;
    restore?: Array<{ id: string; name: string; phones: string[] }>;
    add?: Array<{ id: string; name: string; phones: string[] }>;
  } | null;
  teleport?: {
    spots?: Array<{ id: string; area: string; label: string; x: number; y: number; z: number; kind?: string }>;
    current?: { x: number; y: number; z: number } | null;
  } | null;
}

export interface GarageVehicle {
  key?: string;
  model: string;
  item?: string;
  label: string;
  where: string;
  storage?: string;
  guid?: string;
  plate?: string | null;
  tracked?: boolean;
  modded?: boolean;
  owner?: string | null;
  spot?: string | null;
  upgrades?: string[];
}

export interface GarageProperty {
  id: string;
  kind: string;
  label: string;
  name?: string;
  owned: boolean;
  experimental?: boolean;
}

export interface GarageSpot {
  id: string;
  property: string;
  label: string;
  garage: string;
  free: boolean;
  ambient?: boolean;
  experimental?: boolean;
}

export interface GarageCatalogItem {
  model: string;
  name?: string;
  label: string;
  class?: string;
  tag?: string;
  edition?: unknown;
}

export interface GarageStandoutItem {
  model: string;
  preset: string;
  name: string;
  plate?: string | null;
}

export interface GarageData {
  size?: number;
  autosaveMax?: number;
  items?: number;
  itemsFree?: number;
  maxVehicles?: number;
  freeSpots?: number;
  vehicles: GarageVehicle[];
  spots: GarageSpot[];
  properties: GarageProperty[];
  catalogue: GarageCatalogItem[];
  standouts?: GarageStandoutItem[];
  upgrades?: {
    supported?: string[];
    items?: Array<{ id: string; label: string; category?: string; detail?: string }>;
  };
}

export interface CompletionData {
  checklist?: {
    lines?: Array<{
      key: string;
      label: string;
      section?: string;
      value: number;
      shown?: number;
      of?: number | null;
      unit?: string;
      percent?: number;
      weight?: number;
    }>;
  } | null;
  stunts?: { groups?: Array<{ id: string; label: string; count: number; done: number }> } | null;
  gyms?: { gyms?: Array<{ id: string; label: string; area?: string; owned: boolean }> } | null;
  challenges?: {
    categories?: Array<{ id: string; key: string; label: string; done: number; of: number; rewards?: string[] }>;
  } | null;
  cheats?: { records?: number; of?: number; done?: number; entries?: Array<{ key: string; ids: string[]; done: number; of: number }> } | null;
  compendium?: { types?: Array<{ group: string; discovered: number; candidates: number }> } | null;
  discovery?: { categories?: Array<{ id: string; label: string; kind: string; locations: number; found: number; editable: boolean }> } | null;
  robberies?: { lines?: Array<{ key: string; label: string; value: number; of: number }> } | null;
  fencing?: { lines?: Array<{ key: string; label: string; value: number; of: number; missing: number }> } | null;
  hoops?: { hoops?: Array<{ n: number; name: string; county?: string; found: boolean; scored: boolean }> } | null;
  collectibles?: { categories?: Array<{ key: string; label: string; entries: number; found: number }> } | null;
  gangs?: { checklist?: { value: number; of: number }; allGangs?: { discovered: number; cleared: number } } | null;
  tasks?: { checklist?: { value: number; of: number } } | null;
  activities?: { meditation?: { spots?: Array<{ id: string; label: string; done: boolean }> } } | null;
}

export interface TrophiesData {
  trophies: Array<{
    id: string;
    name: string;
    grade: 'platinum' | 'gold' | 'silver' | 'bronze';
    hidden: boolean;
    req: string;
    settable: boolean;
    state?: string | null;
    done?: boolean;
    plan?: Record<string, unknown> | null;
  }>;
  summary?: {
    total: number;
    settable: number;
    settableDone: number;
    byGrade?: Record<string, number>;
  };
  overall?: {
    label: string;
    stored: number;
    computed: number;
    consistent: boolean;
  };
  awards?: {
    done: number;
    of: number;
    awards?: Array<{ id: string; done: boolean }>;
  };
}

export interface SavedOutfitEntry {
  id: string;
  name?: string | null;
  num?: number | null;
  variant?: string | null;
  src?: string;
  state?: 'add' | 'has' | 'slot_in_use' | string;
  at?: string | null;
  tested?: boolean;
  notes?: string[];
}

export interface ItemsData {
  characters?: Array<{
    key: 'lucia' | 'jason';
    name: string;
    items: number;
    have: string[];
  }>;
  outfits?: {
    characters?: Array<{
      key: 'lucia' | 'jason';
      name: string;
      free: number;
      empty: number;
      inUse: number;
      slots?: Array<{ key: string; name?: string | null; empty?: boolean }>;
      outfits?: SavedOutfitEntry[];
    }>;
  } | null;
  barber?: {
    characters?: Array<{
      key: 'lucia' | 'jason';
      name: string;
      current?: Record<string, { id?: string; name?: string | null } | null>;
      options?: Record<string, Array<{ id: string; name?: string | null }>>;
    }>;
    offer?: Record<string, Record<string, Array<{ id: string; name?: string | null; source?: string }>>>;
  } | null;
  tattoos?: {
    offer?: Array<{ id: string; who: 'lucia' | 'jason'; name?: string | null; owned?: boolean; style?: string | null }>;
    characters?: Record<
      string,
      {
        have?: Record<string, { owned?: boolean; worn?: boolean; flag?: number }>;
        otherHave?: Record<string, { owned?: boolean; worn?: boolean; name?: string | null }>;
      }
    >;
  } | null;
  invRepair?: {
    characters?: Array<{ key: 'lucia' | 'jason'; name: string; state: string; problems?: Record<string, unknown> }>;
  } | null;
}

export interface RawSectionInfo {
  hash: string;
  name: string;
  bytes: number;
  readOnly?: string | false;
  risky?: boolean;
}

/**
 * Staged edits accumulator that compiles directly into a valid POST /api/patch body.
 */
export interface PendingPatch {
  money: Record<string, { inv: number; idx: number; value: number; newValue: number; stacks?: boolean; repair?: boolean }>;
  ammo: Record<string, { inv: number; idx: number; value: number; newValue: number }>;
  world: Record<string, unknown>;
  guns: { lucia: string[]; jason: string[] };
  consumables: { lucia?: 'all'; jason?: 'all' };
  missingAmmo: { lucia?: 'all'; jason?: 'all' };
  garage: {
    add: Array<{ model: string; spot?: string; plate?: string; record?: string; standout?: string }>;
    remove: string[];
    plates: Array<{ key: string; from: string; to: string }>;
    upgrades: Array<{ key: string; add: string[] }>;
    propertiesGive: string[];
  };
  itemsAdd: Array<{ owner: 'lucia' | 'jason'; item: string }>;
  tattoosAdd: Array<{ owner: 'lucia' | 'jason'; item: string }>;
  tattoosRemove: Array<{ owner: 'lucia' | 'jason'; item: string }>;
  outfits: {
    lucia: { add: string[]; clear: string[] };
    jason: { add: string[]; clear: string[] };
  };
  barber: Record<string, Record<string, string>>;
  fixInventory: Record<string, boolean>;
  completion: Record<string, unknown>;
  raw: Array<{ section: string; path: Array<string | number>; value: string; newValue: number | boolean }>;
}

export function createEmptyPatch(): PendingPatch {
  return {
    money: {},
    ammo: {},
    world: {},
    guns: { lucia: [], jason: [] },
    consumables: {},
    missingAmmo: {},
    garage: { add: [], remove: [], plates: [], upgrades: [], propertiesGive: [] },
    itemsAdd: [],
    tattoosAdd: [],
    tattoosRemove: [],
    outfits: { lucia: { add: [], clear: [] }, jason: { add: [], clear: [] } },
    barber: {},
    fixInventory: {},
    completion: {},
    raw: []
  };
}

export function countPendingEdits(p: PendingPatch): number {
  let n = 0;
  n += Object.keys(p.money).length;
  n += Object.keys(p.ammo).length;
  n += Object.keys(p.world).length;
  n += p.guns.lucia.length + p.guns.jason.length;
  n += (p.consumables.lucia ? 1 : 0) + (p.consumables.jason ? 1 : 0);
  n += (p.missingAmmo.lucia ? 1 : 0) + (p.missingAmmo.jason ? 1 : 0);
  n += p.garage.add.length + p.garage.remove.length + p.garage.plates.length + p.garage.upgrades.length + p.garage.propertiesGive.length;
  n += p.itemsAdd.length + p.tattoosAdd.length + p.tattoosRemove.length;
  n += p.outfits.lucia.add.length + p.outfits.lucia.clear.length + p.outfits.jason.add.length + p.outfits.jason.clear.length;
  n += Object.values(p.barber).reduce((acc, obj) => acc + Object.keys(obj).length, 0);
  n += Object.values(p.fixInventory).filter(Boolean).length;
  n += Object.keys(p.completion).length;
  n += p.raw.length;
  return n;
}

export function buildPatchPayload(slotFile: string, p: PendingPatch): Record<string, unknown> {
  const body: Record<string, unknown> = { slot: slotFile };

  const moneyList = Object.values(p.money);
  if (moneyList.length > 0) body.money = moneyList;

  const ammoList = Object.values(p.ammo);
  if (ammoList.length > 0) body.ammo = ammoList;

  if (Object.keys(p.world).length > 0) body.world = p.world;

  const gunsObj: Record<string, unknown> = {};
  if (p.guns.lucia.length > 0) gunsObj.lucia = p.guns.lucia;
  if (p.guns.jason.length > 0) gunsObj.jason = p.guns.jason;
  if (Object.keys(gunsObj).length > 0) body.guns = gunsObj;

  if (p.consumables.lucia || p.consumables.jason) body.consumables = p.consumables;
  if (p.missingAmmo.lucia || p.missingAmmo.jason) body.missingAmmo = p.missingAmmo;

  const gObj: Record<string, unknown> = {};
  if (p.garage.add.length > 0) {
    gObj.add = p.garage.add;
    if (p.garage.add.some((a) => a.standout)) gObj.experimental = true;
  }
  if (p.garage.remove.length > 0) gObj.remove = p.garage.remove;
  if (p.garage.plates.length > 0) gObj.plates = p.garage.plates;
  if (p.garage.upgrades.length > 0) gObj.upgrades = p.garage.upgrades;
  if (p.garage.propertiesGive.length > 0) gObj.properties = { give: p.garage.propertiesGive };
  if (Object.keys(gObj).length > 0) body.garage = gObj;

  if (p.itemsAdd.length > 0) body.items = { add: p.itemsAdd };
  if (p.tattoosAdd.length > 0 || p.tattoosRemove.length > 0) {
    body.tattoos = {
      ...(p.tattoosAdd.length > 0 ? { add: p.tattoosAdd } : {}),
      ...(p.tattoosRemove.length > 0 ? { remove: p.tattoosRemove } : {})
    };
  }

  const outfitsClean: Record<string, { add?: string[]; clear?: string[] }> = {};
  for (const who of ['lucia', 'jason'] as const) {
    const o = p.outfits[who];
    if (o.add.length > 0 || o.clear.length > 0) {
      outfitsClean[who] = {
        ...(o.add.length > 0 ? { add: o.add } : {}),
        ...(o.clear.length > 0 ? { clear: o.clear } : {})
      };
    }
  }
  if (Object.keys(outfitsClean).length > 0) body.outfits = outfitsClean;

  const barberClean: Record<string, Record<string, string>> = {};
  for (const [who, vals] of Object.entries(p.barber)) {
    if (Object.keys(vals).length > 0) barberClean[who] = vals;
  }
  if (Object.keys(barberClean).length > 0) body.barber = barberClean;

  const invRep: Record<string, boolean> = {};
  for (const [who, v] of Object.entries(p.fixInventory)) {
    if (v) invRep[who] = true;
  }
  if (Object.keys(invRep).length > 0) body.fixInventory = invRep;

  if (Object.keys(p.completion).length > 0) body.completion = p.completion;
  if (p.raw.length > 0) body.raw = p.raw;

  return body;
}
