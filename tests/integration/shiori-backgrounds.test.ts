import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { registerWithKey } from "@/client/auth/flow";
import { listAddedBackgrounds } from "@/server/repositories/shiori-backgrounds";
import { shioriBackgroundCandidates } from "@/server/services/shiori-backgrounds";
import { generateKeyPair } from "@/shared/auth/keys";
import { SHIORI_UPLOAD_MAX_BYTES } from "@/shared/shiori/upload";
import { newDevice, TEST_ORIGIN, type Device, type Route } from "./http-device";
import { createTestDatabase, type TestDatabase } from "./test-database";

// ADR-004 5: admin management of the backgrounds of 言の葉のしおり, through the Route Handlers,
// against PostgreSQL with the app_runtime role.
let database: TestDatabase;
let routes: Route[];

beforeAll(async () => {
  database = await createTestDatabase();
  process.env.DATABASE_URL = database.runtimeUrl;
  process.env.APP_ORIGIN = TEST_ORIGIN;
  const list = await import("@/app/api/admin/shiori-backgrounds/route");
  const one = await import("@/app/api/admin/shiori-backgrounds/[id]/route");
  const preview = await import("@/app/api/admin/shiori-backgrounds/[id]/image/route");
  const image = await import("@/app/shiori/backgrounds/[id]/route");
  routes = [
    { method: "POST", path: "/api/auth/challenge", handler: (await import("@/app/api/auth/challenge/route")).POST },
    { method: "POST", path: "/api/auth/verify", handler: (await import("@/app/api/auth/verify/route")).POST },
    { method: "GET", path: "/api/admin/shiori-backgrounds", handler: list.GET },
    { method: "POST", path: "/api/admin/shiori-backgrounds", handler: list.POST },
    { method: "PATCH", path: "/api/admin/shiori-backgrounds/[id]", handler: one.PATCH },
    { method: "DELETE", path: "/api/admin/shiori-backgrounds/[id]", handler: one.DELETE },
    { method: "GET", path: "/api/admin/shiori-backgrounds/[id]/image", handler: preview.GET },
    { method: "GET", path: "/shiori/backgrounds/[id]", handler: image.GET },
  ] as Route[];
});

afterAll(async () => {
  const { db } = await import("@/server/db/client");
  await db().end();
  await database?.drop();
});

async function signedIn(admin = false): Promise<Device> {
  const device = newDevice(routes);
  const keys = generateKeyPair();
  const result = await registerWithKey(keys, { origin: TEST_ORIGIN, fetch: device.fetch });
  if (!result.ok) throw new Error(result.error);
  if (admin) await database.owner`update app_private.accounts set role = 'admin' where public_key = ${Buffer.from(keys.publicKey)}`;
  return device;
}

let shade = 0;
/** A new, distinct PNG each call. */
const distinctPng = () => {
  shade += 1;
  return sharp({ create: { width: 60, height: 100, channels: 3, background: { r: shade % 256, g: (shade * 7) % 256, b: 90 } } }).png().toBuffer();
};
const upload = (device: Device, body: Buffer) =>
  device.fetch("/api/admin/shiori-backgrounds", { method: "POST", headers: { "Content-Type": "image/png" }, body: body as unknown as string });
const toggle = (device: Device, id: string, enabled: boolean) =>
  device.fetch(`/api/admin/shiori-backgrounds/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ enabled }) });
const remove = (device: Device, id: string) => device.fetch(`/api/admin/shiori-backgrounds/${id}`, { method: "DELETE" });
const added = async (response: Response) => ((await response.json()) as { background: { id: string; enabled: boolean } }).background;
const rows = () => database.owner<{ id: string; enabled: boolean }[]>`select id, enabled from app_private.shiori_backgrounds order by id`;

describe("access (SB-06)", () => {
  it("answers 401 signed out and 403 to a regular account on every admin route, and changes nothing", async () => {
    const admin = await signedIn(true);
    const target = await added(await upload(admin, await distinctPng()));
    const before = await rows();
    const anonymous = newDevice(routes);
    const user = await signedIn();
    const file = await distinctPng();
    for (const [device, status] of [[anonymous, 401], [user, 403]] as const) {
      expect((await device.fetch("/api/admin/shiori-backgrounds")).status).toBe(status);
      expect((await upload(device, file)).status).toBe(status);
      expect((await toggle(device, target.id, true)).status).toBe(status);
      const malformed = await device.fetch(`/api/admin/shiori-backgrounds/${target.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: "{not json" });
      expect(malformed.status).toBe(status);
      expect((await remove(device, target.id)).status).toBe(status);
      expect((await device.fetch(`/api/admin/shiori-backgrounds/${target.id}/image`)).status).toBe(status);
    }
    expect(await rows()).toEqual(before);
  });
  it("refuses a state change from another origin", async () => {
    const admin = await signedIn(true);
    const target = await added(await upload(admin, await distinctPng()));
    const foreign = newDevice(routes, { origin: "https://other.example" });
    for (const [name, value] of admin.jar) foreign.jar.set(name, value);
    expect((await toggle(foreign, target.id, true)).status).toBe(403);
    expect((await remove(foreign, target.id)).status).toBe(403);
    expect((await rows()).find((row) => row.id === target.id)).toEqual({ id: target.id, enabled: false });
  });
});

describe("adding, serving, disabling, deleting (SB-09, SB-11)", () => {
  it("adds disabled, previews for admins only, serves only while enabled, and stops at once", async () => {
    const admin = await signedIn(true);
    const reader = newDevice(routes);
    const file = await distinctPng();
    const first = await upload(admin, file);
    expect(first.status).toBe(201);
    const background = await added(first);
    expect(background.enabled).toBe(false);
    // The same image again: no second row, the existing one is returned.
    const again = await upload(admin, file);
    expect(again.status).toBe(200);
    expect((await added(again)).id).toBe(background.id);

    const publicPath = `/shiori/backgrounds/${background.id}`;
    expect((await reader.fetch(publicPath)).status).toBe(404);
    expect((await shioriBackgroundCandidates(database.runtime)).map((b) => b.id)).not.toContain(background.id);
    const previewed = await admin.fetch(`/api/admin/shiori-backgrounds/${background.id}/image`);
    expect(previewed.status).toBe(200);
    expect(previewed.headers.get("content-type")).toBe("image/webp");

    expect((await toggle(admin, background.id, true)).status).toBe(204);
    const served = await reader.fetch(publicPath);
    expect(served.status).toBe(200);
    expect(Object.fromEntries(["content-type", "x-content-type-options", "cache-control"].map((name) => [name, served.headers.get(name)]))).toEqual({
      "content-type": "image/webp",
      "x-content-type-options": "nosniff",
      "cache-control": "no-cache",
    });
    const etag = served.headers.get("etag") ?? "";
    expect(etag).toMatch(/^"[0-9a-f]{64}"$/);
    expect((await sharp(Buffer.from(await served.arrayBuffer())).metadata()).format).toBe("webp");
    const revalidated = await reader.fetch(publicPath, { headers: { "If-None-Match": etag } });
    expect(revalidated.status).toBe(304);
    expect((await shioriBackgroundCandidates(database.runtime)).map((b) => b.id)).toContain(background.id);

    expect((await toggle(admin, background.id, false)).status).toBe(204);
    expect((await reader.fetch(publicPath, { headers: { "If-None-Match": etag } })).status).toBe(404);
    expect((await shioriBackgroundCandidates(database.runtime)).map((b) => b.id)).not.toContain(background.id);

    expect((await toggle(admin, background.id, true)).status).toBe(204);
    expect((await remove(admin, background.id)).status).toBe(204);
    expect((await reader.fetch(publicPath, { headers: { "If-None-Match": etag } })).status).toBe(404);
    expect((await admin.fetch(`/api/admin/shiori-backgrounds/${background.id}/image`)).status).toBe(404);
    expect((await remove(admin, background.id)).status).toBe(404);
    expect((await toggle(admin, background.id, true)).status).toBe(404);
    expect((await shioriBackgroundCandidates(database.runtime)).map((b) => b.id)).not.toContain(background.id);
  });
  it("answers 404 for ids that are not uuids or do not exist", async () => {
    const admin = await signedIn(true);
    expect((await newDevice(routes).fetch("/shiori/backgrounds/shiori-sakura")).status).toBe(404);
    expect((await newDevice(routes).fetch(`/shiori/backgrounds/${randomUUID()}`)).status).toBe(404);
    expect((await toggle(admin, "not-a-uuid", true)).status).toBe(404);
  });
  it("lists without the image column (SB-11)", async () => {
    const admin = await signedIn(true);
    await upload(admin, await distinctPng());
    const [row] = await listAddedBackgrounds(database.runtime);
    expect(Object.keys(row ?? {}).sort()).toEqual(["createdAt", "enabled", "height", "id", "width"]);
    const response = (await (await admin.fetch("/api/admin/shiori-backgrounds")).json()) as { items: Record<string, unknown>[] };
    expect(response.items.length).toBeGreaterThan(0);
    for (const item of response.items) expect(Object.keys(item).sort()).toEqual(["createdAt", "enabled", "height", "id", "width"]);
  });
});

describe("upload checks through the route (SB-07)", () => {
  it("refuses a body over 3 MB with 413 and an SVG named .png with 422, storing nothing", async () => {
    const admin = await signedIn(true);
    const before = await rows();
    const tooLarge = await upload(admin, Buffer.alloc(SHIORI_UPLOAD_MAX_BYTES + 1, 0x89));
    expect(tooLarge.status).toBe(413);
    const svg = await upload(admin, Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'));
    expect(svg.status).toBe(422);
    expect(await svg.json()).toEqual({ error: "validation_failed", rules: ["image_format"] });
    expect(await rows()).toEqual(before);
  });
});

describe("limit under concurrency (SB-10)", () => {
  it("never stores more than 20, even when added at the same time", async () => {
    const admin = await signedIn(true);
    const present = (await rows()).length;
    for (let i = present; i < 17; i++) expect((await upload(admin, await distinctPng())).status).toBe(201);
    const files = await Promise.all(Array.from({ length: 6 }, () => distinctPng()));
    const statuses = (await Promise.all(files.map((file) => upload(admin, file)))).map((response) => response.status).sort();
    expect(statuses).toEqual([201, 201, 201, 409, 409, 409]);
    expect(await rows()).toHaveLength(20);
    const refused = await upload(admin, await distinctPng());
    expect(await refused.json()).toEqual({ error: "conflict", rules: ["background_limit"] });
  });
});
