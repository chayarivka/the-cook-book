import { Prisma, type PrismaClient, type MeasurementUnit } from "../generated/prisma/client.js";
import * as lists from "../repositories/shoppingLists.js";
import { scale, type Quantity } from "../shared/quantity.js";
import { measurement } from "../validators/measurement.js";
import type { CreateList, PatchItem, PutList } from "../validators/shoppingLists.js";
import type { Selection } from "../validators/shoppingPreview.js";
import { AuthUnavailable, type Identity } from "./auth.js";
import { accumulate, finalAmount, QuantityOutOfRange, recipeTotals } from "./shoppingPreview.js";

type Session = Identity["session"];
type Tx = Prisma.TransactionClient;
type Line = { id?: number; name: string; unit: MeasurementUnit; quantity: string | null; isPurchased?: boolean };
type Entry = Omit<Line, "quantity"> & { quantity: Quantity | null };
export class InvalidMeasurement extends Error {}

function exact(line: Line): Entry {
  return { ...line, quantity: line.quantity === null ? null : scale(line.quantity, 1, 1) };
}

async function merge(tx: Tx, session: Session, id: number, existing: Line[], manual: Line[], recipes?: Selection[]) {
  const generated = recipes ? await recipeTotals(tx, session, recipes) : [];
  const lines: Entry[] = [...existing.map(exact), ...generated, ...manual.map(exact)];
  if (!lines.length) return;
  const keys = await lists.keys(tx, lines.map(line => line.name));
  const totals = new Map<string, Entry>();
  const changed = new Set<number>();
  const saved = new Map(existing.map(line => [line.id, line.quantity]));
  for (const [index, line] of lines.entries()) {
    const previous = accumulate(totals, keys[index].key, line);
    if (previous) {
      previous.isPurchased = false;
      if (previous.id !== undefined) changed.add(previous.id);
    }
  }
  const additions = [];
  const changes = [];
  for (const line of totals.values()) {
    if (line.id === undefined) {
      additions.push({ ingredientName: line.name, unit: line.unit, quantity: finalAmount(line.quantity),
        isPurchased: line.isPurchased ?? false });
    } else if (changed.has(line.id)) {
      const quantity = finalAmount(line.quantity);
      // A positive addition must increase the stored amount after final rounding.
      if (quantity !== null && quantity === saved.get(line.id)) throw new QuantityOutOfRange();
      changes.push({ id: line.id, quantity });
    }
  }
  await lists.saveItems(tx, session, id, additions, changes);
}

export async function createSnapshot(tx: Tx, session: Session, input: CreateList) {
  const { id } = await lists.create(tx, session, input.name);
  await merge(tx, session, id, [], input.items, input.recipes);
  return lists.detail(tx, session, id);
}

export function shoppingLists(db: PrismaClient | undefined) {
  function client() {
    if (!db) throw new AuthUnavailable();
    return db;
  }

  async function snapshot<T>(run: (tx: Tx) => Promise<T>) {
    try {
      return await client().$transaction(run, { isolationLevel: "RepeatableRead" });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") {
        throw new lists.ListConflict();
      }
      throw error;
    }
  }

  function change(session: Session, id: number, version: Date, apply: (tx: Tx) => Promise<void>, name?: string) {
    return snapshot(async tx => {
      await lists.lock(tx, session, id, version, name);
      await apply(tx);
      return lists.detail(tx, session, id);
    });
  }

  return {
    list: (session: Session) => lists.list(client(), session),
    get: (session: Session, id: number) => snapshot(tx => lists.detail(tx, session, id)),
    create: (session: Session, input: CreateList) => snapshot(tx => createSnapshot(tx, session, input)),
    put: (session: Session, id: number, input: PutList) =>
      change(session, id, input.updatedAt, async tx => {
        if (input.items !== undefined) {
          await lists.clear(tx, session, id);
          await merge(tx, session, id, [], input.items);
        }
      }, input.name),
    remove: (session: Session, id: number, version: Date) => snapshot(async tx => {
      await lists.lock(tx, session, id, version);
      await lists.remove(tx, session, id);
    }),
    append: (session: Session, id: number, version: Date, manual: Line[], recipes?: Selection[]) =>
      change(session, id, version, async tx => {
        const existing = await lists.detail(tx, session, id);
        await merge(tx, session, id, existing.items, manual, recipes);
      }),
    item: (session: Session, id: number, itemId: number, version: Date, input: PatchItem | null) =>
      change(session, id, version, async tx => {
        const { unit } = await lists.findItem(tx, session, id, itemId);
        if (!input) {
          await lists.editItem(tx, session, id, itemId, null);
          return;
        }
        const { quantity, isPurchased } = input;
        if (quantity !== undefined && !measurement.safeParse({ unit, quantity }).success) throw new InvalidMeasurement();
        await lists.editItem(tx, session, id, itemId, { quantity, isPurchased });
      }),
  };
}
