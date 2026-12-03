import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asUser, createTestDb } from "../helpers/pglite";

const userA = "00000000-0000-0000-0000-00000000000a";
const userB = "00000000-0000-0000-0000-00000000000b";

let db: PGlite;
let orgA: string;
let orgB: string;

async function one<T>(q: Promise<{ rows: T[] }>): Promise<T> {
  return (await q).rows[0];
}

beforeAll(async () => {
  db = await createTestDb();
  orgA = (await one<{ id: string }>(db.query("INSERT INTO orgs (name, type) VALUES ('A', 'pms') RETURNING id"))).id;
  orgB = (await one<{ id: string }>(db.query("INSERT INTO orgs (name, type) VALUES ('B', 'pms') RETURNING id"))).id;
  await db.query("INSERT INTO memberships (user_id, org_id) VALUES ($1, $2), ($3, $4)", [userA, orgA, userB, orgB]);

  const inst = await one<{ id: string }>(
    db.query("INSERT INTO instruments (type, name) VALUES ('equity_listed', 'Test Co') RETURNING id"),
  );
  const ev = await one<{ id: string }>(
    db.query(
      "INSERT INTO events (type, title, source_name, published_at, dedupe_hash) VALUES ('manual', 'E', 'x', now(), 'h1') RETURNING id",
    ),
  );
  for (const org of [orgA, orgB]) {
    const client = await one<{ id: string }>(
      db.query("INSERT INTO clients (org_id, name) VALUES ($1, 'C') RETURNING id", [org]),
    );
    const pf = await one<{ id: string }>(
      db.query(
        "INSERT INTO portfolios (org_id, client_id, name, source, as_of) VALUES ($1, $2, 'P', 'manual', now()) RETURNING id",
        [org, client.id],
      ),
    );
    await db.query(
      "INSERT INTO holdings (org_id, portfolio_id, instrument_id, value_inr, as_of) VALUES ($1, $2, $3, 100, now())",
      [org, pf.id, inst.id],
    );
    await db.query(
      "INSERT INTO impacts (org_id, event_id, client_id, exposure_inr, exposure_pct, matched_via, details) VALUES ($1, $2, $3, 1, 1, 'direct', '{}')",
      [org, ev.id, client.id],
    );
    await db.query("INSERT INTO client_notes (org_id, client_id, body_md) VALUES ($1, $2, 'note')", [org, client.id]);
  }
}, 60_000);

describe("row level security", () => {
  for (const table of ["holdings", "impacts", "client_notes", "clients", "portfolios"]) {
    it(`user in org A only sees org A ${table}`, async () => {
      const rows = await asUser(db, userA, async (q) => (await q.query<{ org_id: string }>(`SELECT org_id FROM ${table}`)).rows);
      expect(rows.length).toBeGreaterThan(0);
      expect(rows.every((r) => r.org_id === orgA)).toBe(true);
    });
  }

  it("user in org A cannot read org B holdings by id filter", async () => {
    const rows = await asUser(db, userA, async (q) =>
      (await q.query("SELECT * FROM holdings WHERE org_id = $1", [orgB])).rows,
    );
    expect(rows).toEqual([]);
  });

  it("user in org A cannot write into org B", async () => {
    await expect(
      asUser(db, userA, (q) => q.query("INSERT INTO clients (org_id, name) VALUES ($1, 'intruder')", [orgB])),
    ).rejects.toThrow();
  });

  it("lets a user edit their display name but not their platform role", async () => {
    await db.query("INSERT INTO profiles (user_id, full_name) VALUES ($1, 'Example')", [userA]);
    const rows = await asUser(db, userA, (q) => q.query("UPDATE profiles SET full_name = 'Updated' RETURNING full_name"));
    expect(rows.rows).toEqual([{ full_name: "Updated" }]);
    await expect(asUser(db, userA, (q) => q.query("UPDATE profiles SET is_platform_admin = true"))).rejects.toThrow();
  });

  it("keeps workspace type, demo status, and calculated exposure server-managed", async () => {
    await expect(asUser(db, userA, (q) => q.query("UPDATE orgs SET is_demo = true"))).rejects.toThrow();
    await expect(asUser(db, userA, (q) => q.query("UPDATE impacts SET exposure_pct = 99"))).rejects.toThrow();
  });

  it("rejects a portfolio referencing another org's client", async () => {
    const other = await one<{ id: string }>(db.query("SELECT id FROM clients WHERE org_id = $1", [orgB]));
    await expect(asUser(db, userA, (q) => q.query(
      "INSERT INTO portfolios (org_id, client_id, name, source, as_of) VALUES ($1, $2, 'P', 'manual', now())",
      [orgA, other.id],
    ))).rejects.toThrow();
  });

  it("anonymous sessions see nothing", async () => {
    await db.exec("BEGIN; SET LOCAL ROLE anon;");
    try {
      await expect(db.query("SELECT * FROM holdings")).rejects.toThrow();
    } finally {
      await db.exec("ROLLBACK");
    }
  });
});
