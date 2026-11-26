/**
 * In-memory stand-in for the few Prisma calls the order actions make. It MODELS PostgreSQL's default
 * READ COMMITTED behaviour: uncommitted writes are invisible to others; a write locks its row until the
 * transaction ends; a write that had to wait re-checks its WHERE against the newest committed row; a
 * failed transaction leaves nothing behind. It is a model, not PostgreSQL: it proves how the code reacts
 * to these rules, not that a real database follows them. No deadlock detection.
 */
type Row = {
  status?: string;
  stock: number;
  usedCount: number;
  maxUses: number | null;
  items: { variantId: string | null; [column: string]: unknown }[];
  [column: string]: unknown;
};
type Where = { where: { id: string; status?: string } };
type CodeWhere = { where: { code: string } };
type Update = Where & { data: Record<string, unknown> };
type Claim = { where: { id: string; status?: string; paymentStatus?: { in: string[] }; updatedAt?: Date }; data: Record<string, unknown> };
type StockUpdate = { where: { id: string; stock: { gte: number } }; data: { stock: { increment: number; decrement: number } } };
/** Reservation (`stock >= n`, decrement) or an admin save (`stock = seen`, set). */
type StockClaim = { where: { id: string; productId?: string; stock: number | { gte: number } }; data: { stock: number | { decrement: number } } };
type NewItem = { product: { connect: { id: string } }; variant: { connect: { id: string } }; [column: string]: unknown };
type NewOrder = { data: { id?: string; items: { create: NewItem[] }; [column: string]: unknown } };
type CustomerRow = { data?: Record<string, unknown>; where?: Record<string, unknown>; create?: Record<string, unknown> };

export function createFakeOrderDb() {
  const committed = new Map<string, Partial<Row> & Record<string, unknown>>(); // "order:ID" | "variant:ID" | "coupon:CODE"
  const audits: Row[] = [];
  const owners = new Map<string, Tx>();
  const control = {
    /** Operation names that should throw, e.g. "auditLog.create". The number is how many calls succeed first. */
    fail: new Map<string, number>(),
    /** Awaited by every transaction just before it commits. */
    beforeCommit: null as null | (() => Promise<void>),
    blocked: 0,
    onBlocked: null as null | (() => void),
    commits: 0,
    rollbacks: 0,
    log: [] as string[],
  };

  interface Tx {
    overlay: Map<string, Row | null>;
    audits: Row[];
    held: Set<string>;
    done: Promise<void>;
    finish: () => void;
  }
  const newTx = (): Tx => {
    let finish!: () => void;
    const done = new Promise<void>((r) => (finish = r));
    return { overlay: new Map(), audits: [], held: new Set(), done, finish };
  };

  // Prisma's @updatedAt: every write to an order gives it a new, later version.
  let version = Date.UTC(2026, 0, 2);
  // Like Prisma, a field set to `undefined` is left unchanged.
  const defined = (data: Record<string, unknown>) => Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined));
  const touched = (r: Row, data: Record<string, unknown>) => ({ ...r, ...defined(data), updatedAt: new Date(++version) }) as Row;

  const tick = () => new Promise((r) => setTimeout(r, 0));
  const read = (tx: Tx | null, key: string): Row | null => {
    const row = tx?.overlay.has(key) ? tx.overlay.get(key) : committed.get(key);
    return row ? (structuredClone(row) as Row) : null;
  };

  async function step(name: string) {
    control.log.push(name);
    await tick();
    const left = control.fail.get(name);
    if (left === undefined) return;
    if (left > 0) control.fail.set(name, left - 1);
    else throw new Error(`injected failure: ${name}`);
  }

  async function lock(tx: Tx, key: string) {
    for (let owner = owners.get(key); owner && owner !== tx; owner = owners.get(key)) {
      control.blocked++;
      control.onBlocked?.();
      await owner.done;
    }
    owners.set(key, tx);
  }
  const unlock = (tx: Tx, key: string) => {
    if (owners.get(key) === tx) owners.delete(key);
  };

  /** UPDATE/DELETE of one row: lock, then re-check the condition against the newest version. */
  async function write(tx: Tx, key: string, matches: (r: Row) => boolean, change: (r: Row) => Row | null) {
    await lock(tx, key);
    const row = read(tx, key);
    if (!row || !matches(row)) {
      if (!tx.held.has(key)) unlock(tx, key);
      return 0;
    }
    tx.held.add(key);
    tx.overlay.set(key, change(row));
    return 1;
  }

  const mustWrite = async (tx: Tx, key: string, change: (r: Row) => Row | null) => {
    if (!(await write(tx, key, () => true, change))) throw Object.assign(new Error("Record not found"), { code: "P2025" });
  };

  const client = (tx: Tx) => ({
    order: {
      // INSERT with a primary key: waits for a competing insert of the same id, then fails if it committed.
      create: async ({ data }: NewOrder) => {
        await step("order.create");
        const id = data.id ?? `generated-${++version}`;
        await lock(tx, `order:${id}`);
        if (read(tx, `order:${id}`)) throw Object.assign(new Error("Unique constraint failed"), { code: "P2002" });
        const items = data.items.create.map(({ product, variant, ...item }) => ({ ...item, productId: product.connect.id, variantId: variant.connect.id }));
        const row = { ...data, id, number: 1001 + [...committed.keys()].filter((k) => k.startsWith("order:")).length, status: "PENDING", items } as unknown as Row;
        tx.held.add(`order:${id}`);
        tx.overlay.set(`order:${id}`, row);
        return structuredClone(row);
      },
      findUnique: async ({ where }: Where) => (await step("order.findUnique"), read(tx, `order:${where.id}`)),
      findUniqueOrThrow: async ({ where }: Where) => {
        await step("order.findUniqueOrThrow");
        const row = read(tx, `order:${where.id}`);
        if (!row) throw Object.assign(new Error("Record not found"), { code: "P2025" });
        return row;
      },
      updateMany: async ({ where, data }: Claim) => {
        await step("order.updateMany");
        const unknown = Object.keys(where).filter((k) => !["id", "status", "paymentStatus", "updatedAt"].includes(k));
        if (unknown.length) throw new Error("unsupported condition: " + unknown.join());
        const matches = (r: Row) =>
          (where.status === undefined || r.status === where.status) &&
          (where.paymentStatus === undefined || where.paymentStatus.in.includes(r.paymentStatus as string)) &&
          (where.updatedAt === undefined || (r.updatedAt as Date | undefined)?.getTime() === where.updatedAt.getTime());
        return { count: await write(tx, `order:${where.id}`, matches, (r) => touched(r, data)) };
      },
      update: async ({ where, data }: Update) => {
        await step("order.update");
        await mustWrite(tx, `order:${where.id}`, (r) => touched(r, data));
      },
      delete: async ({ where }: Where) => {
        await step("order.delete");
        await mustWrite(tx, `order:${where.id}`, () => null);
      },
    },
    productVariant: {
      update: async ({ where, data }: StockUpdate) => {
        await step("productVariant.update");
        await mustWrite(tx, `variant:${where.id}`, (r) => ({ ...r, stock: r.stock + data.stock.increment }));
      },
      updateMany: async ({ where, data }: StockClaim) => {
        await step("productVariant.updateMany");
        control.log.push(`stock-lock:${where.id}`);
        const matches = (r: Row) =>
          (where.productId === undefined || r.productId === where.productId) &&
          (typeof where.stock === "number" ? r.stock === where.stock : r.stock >= where.stock.gte);
        const change = (r: Row) => ({ ...r, stock: typeof data.stock === "number" ? data.stock : r.stock - data.stock.decrement });
        return { count: await write(tx, `variant:${where.id}`, matches, change) };
      },
      findUnique: async ({ where }: Where) => {
        await step("productVariant.findUnique");
        const row = read(tx, `variant:${where.id}`);
        return row && { ...row, productId: row.productId ?? "p1", size: row.size ?? "M", product: { name: "Hoodie" } };
      },
    },
    coupon: {
      findUnique: async ({ where }: CodeWhere) => (await step("coupon.findUnique"), read(tx, `coupon:${where.code}`)),
    },
    product: {
      findMany: async ({ where }: { where: { id: { in: string[] } } }) => {
        await step("product.findMany");
        return where.id.in.map((id) => read(tx, `product:${id}`)).filter((p) => p !== null);
      },
    },
    customer: {
      upsert: async ({ create }: CustomerRow) => (await step("customer.upsert"), { id: "cust-1", ...create }),
      findFirst: async () => (await step("customer.findFirst"), null),
      update: async ({ data }: CustomerRow) => (await step("customer.update"), { id: "cust-1", ...data }),
      create: async ({ data }: CustomerRow) => (await step("customer.create"), { id: "cust-1", ...data }),
    },
    $executeRaw: async (strings: TemplateStringsArray, code: string) => {
      const sql = strings.join("?");
      const release = sql.includes('GREATEST("usedCount" - 1, 0)');
      if (!release && !(sql.includes('"usedCount" + 1') && sql.includes('"usedCount" < "maxUses"'))) throw new Error("unexpected SQL: " + sql);
      await step(release ? "coupon.release" : "coupon.reserve");
      // Checkout addresses the coupon by id; order changes address it by code.
      const byId = sql.includes('WHERE "id" =');
      const key = byId ? [...committed].find(([k, r]) => k.startsWith("coupon:") && r.id === code)?.[0] : `coupon:${code}`;
      return write(
        tx,
        key ?? "coupon:missing",
        (r) => release || r.maxUses === null || r.usedCount < r.maxUses,
        (r) => ({ ...r, usedCount: release ? Math.max(r.usedCount - 1, 0) : r.usedCount + 1 })
      );
    },
    auditLog: {
      create: async ({ data }: { data: Row }) => (await step("auditLog.create"), tx.audits.push(data)),
    },
  });

  const prisma = {
    $transaction: async (fn: (tx: ReturnType<typeof client>) => Promise<unknown>, _options?: unknown) => {
      void _options;
      await step("transaction.begin");
      const tx = newTx();
      try {
        const result = await fn(client(tx));
        await control.beforeCommit?.();
        await step("transaction.commit");
        for (const [key, row] of tx.overlay) {
          if (row) committed.set(key, row);
          else committed.delete(key);
        }
        audits.push(...tx.audits);
        control.commits++;
        return result;
      } catch (e) {
        control.rollbacks++;
        throw e;
      } finally {
        for (const key of tx.held) unlock(tx, key);
        tx.finish();
      }
    },
    // Calls through the global client run outside any transaction; each write commits on its own.
    order: {
      findUnique: async ({ where }: Where) => (await step("order.findUnique"), read(null, `order:${where.id}`)),
      findFirst: async ({ where }: { where: { number: number; email?: string; phone?: string } }) => {
        await step("order.findFirst");
        for (const [key, r] of committed) {
          if (key.startsWith("order:") && Object.entries(where).every(([k, v]) => r[k] === v)) return structuredClone(r);
        }
        return null;
      },
      updateMany: (args: Claim) => prisma.$transaction((tx) => tx.order.updateMany(args)) as Promise<{ count: number }>,
      update: (args: Update) => prisma.$transaction((tx) => tx.order.update(args)),
      findUniqueOrThrow: async ({ where }: Where) => (await step("order.findUniqueOrThrow"), read(null, `order:${where.id}`)!),
    },
    auditLog: { create: async ({ data }: { data: Row }) => (await step("auditLog.create"), audits.push(data)) },
  };

  return { prisma, committed, audits, control };
}
