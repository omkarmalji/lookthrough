import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asUser, createTestDb } from "../helpers/pglite";

const userA = "00000000-0000-0000-0000-00000000000a";
const userB = "00000000-0000-0000-0000-00000000000b";
const analystA = "00000000-0000-0000-0000-00000000000c";

let db: PGlite;
let orgA: string;
let orgB: string;
let privateA: string;
let privateB: string;

async function one<T>(q: Promise<{ rows: T[] }>): Promise<T> {
  return (await q).rows[0];
}

beforeAll(async () => {
  db = await createTestDb();
  orgA = (await one<{ id: string }>(db.query("INSERT INTO orgs (name, type) VALUES ('A', 'pms') RETURNING id"))).id;
  orgB = (await one<{ id: string }>(db.query("INSERT INTO orgs (name, type) VALUES ('B', 'pms') RETURNING id"))).id;
  await db.query("INSERT INTO memberships (user_id, org_id, role) VALUES ($1, $2, 'owner'), ($3, $4, 'owner'), ($5, $2, 'analyst')",
    [userA, orgA, userB, orgB, analystA]);

  async function insertPrivateMarket(orgId: string) {
    const { id } = await one<{ id: string }>(db.query(
      "INSERT INTO instruments (type, name, owner_org_id) VALUES ('unlisted_equity', 'Private Co', $1) RETURNING id", [orgId],
    ));
    await db.query("INSERT INTO private_company_profiles (instrument_id) VALUES ($1)", [id]);
    await db.query(
      "INSERT INTO dealer_quotes (instrument_id, site, url, price, observed_at) VALUES ($1, 'sharescart', 'https://sharescart.com/', 100, '2026-12-14 18:35Z')",
      [id],
    );
    return id;
  }
  privateA = await insertPrivateMarket(orgA);
  privateB = await insertPrivateMarket(orgB);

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

  for (const [table, column, updatedValue] of [
    ["private_company_profiles", "legal_name", "'Updated Ltd'"],
    ["dealer_quotes", "price", "123"],
  ]) {
    it(`members only see their own org's ${table}`, async () => {
      const select = `SELECT instrument_id FROM ${table}`;
      expect((await asUser(db, analystA, (q) => q.query(select))).rows).toEqual([{ instrument_id: privateA }]);
      expect((await asUser(db, userB, (q) => q.query(select + " WHERE instrument_id = $1", [privateA]))).rows).toEqual([]);
      expect((await asUser(db, userB, (q) => q.query(select))).rows).toEqual([{ instrument_id: privateB }]);
    });

    it(`only the owning org's owners can write ${table}`, async () => {
      const update = `UPDATE ${table} SET ${column} = ${updatedValue} WHERE instrument_id = $1 RETURNING instrument_id`;
      expect((await asUser(db, analystA, (q) => q.query(update, [privateA]))).rows).toEqual([]);
      expect((await asUser(db, userB, (q) => q.query(update, [privateA]))).rows).toEqual([]);
      expect((await asUser(db, userA, (q) => q.query(update, [privateA]))).rows).toEqual([{ instrument_id: privateA }]);
      const move = `UPDATE ${table} SET instrument_id = $1 WHERE instrument_id = $2`;
      await expect(asUser(db, userA, (q) => q.query(move, [privateB, privateA]))).rejects.toThrow(/row-level security/);
    });
  }

  it("keeps private market rows hidden from anon even if the role has table grants", async () => {
    await db.exec("BEGIN; GRANT SELECT ON private_company_profiles, dealer_quotes TO anon; SET LOCAL ROLE anon;");
    try {
      expect((await db.query("SELECT * FROM private_company_profiles")).rows).toEqual([]);
      expect((await db.query("SELECT * FROM dealer_quotes")).rows).toEqual([]);
    } finally {
      await db.exec("ROLLBACK");
    }
  });

  it("keeps private market rows read only in the shared sample workspace", async () => {
    await db.query("UPDATE orgs SET is_demo = true WHERE id = $1", [orgA]);
    try {
      const rows = await asUser(db, userA, async (q) => {
        const profile = await q.query("UPDATE private_company_profiles SET track_public = true RETURNING instrument_id");
        const quote = await q.query("DELETE FROM dealer_quotes RETURNING instrument_id");
        const readable = await q.query("SELECT instrument_id FROM private_company_profiles");
        return { profile: profile.rows, quote: quote.rows, readable: readable.rows };
      });
      expect(rows).toEqual({ profile: [], quote: [], readable: [{ instrument_id: privateA }] });
    } finally {
      await db.query("UPDATE orgs SET is_demo = false WHERE id = $1", [orgA]);
    }
  });

  it("keeps one quote per site and Kolkata calendar day", async () => {
    const insert = "INSERT INTO dealer_quotes (instrument_id, site, url, price, observed_at) VALUES ($1, 'sharescart', 'https://sharescart.com/', 100, $2) RETURNING observed_on::text";
    await expect(db.query(insert, [privateA, "2026-12-15 18:29Z"])).rejects.toThrow(/unique constraint/);
    expect((await db.query(insert, [privateA, "2026-12-15 18:30Z"])).rows).toEqual([{ observed_on: "2026-12-16" }]);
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
