import { NextRequest } from "next/server";

/**
 * A minimal browser for integration tests: routes requests to the real Route Handlers, keeps the
 * cookies it was given, drops expired ones and sends an Origin header like a browser would.
 */
export const TEST_ORIGIN = "https://elseglow.example";

type Handler = (request: NextRequest, context: { params: Promise<Record<string, string>> }) => Promise<Response>;
export type Route = { method: string; path: string; handler: Handler };

export type Device = {
  fetch: typeof fetch;
  jar: Map<string, string>;
  requests: string[];
  setCookies: string[];
};

/** `path` may contain `[name]` segments, as in the app directory. */
function match(route: Route, method: string, pathname: string): Record<string, string> | null {
  if (route.method !== method) return null;
  const names: string[] = [];
  const pattern = new RegExp(
    `^${route.path.replace(/\[([^\]]+)\]/g, (_all, name: string) => {
      names.push(name);
      return "([^/]+)";
    })}$`,
  );
  const found = pattern.exec(pathname);
  if (!found) return null;
  return Object.fromEntries(names.map((name, index) => [name, decodeURIComponent(found[index + 1] ?? "")]));
}

export function newDevice(routes: Route[], options: { origin?: string | null } = {}): Device {
  const jar = new Map<string, string>();
  const requests: string[] = [];
  const setCookies: string[] = [];
  const sendOrigin = options.origin === undefined ? TEST_ORIGIN : options.origin;

  const deviceFetch: typeof fetch = async (input, init) => {
    const url = new URL(String(input), TEST_ORIGIN);
    const method = (init?.method ?? "GET").toUpperCase();
    requests.push(`${method} ${url.pathname}`);
    const headers = new Headers(init?.headers);
    if (sendOrigin) headers.set("origin", sendOrigin);
    if (jar.size) headers.set("cookie", [...jar].map(([name, value]) => `${name}=${value}`).join("; "));

    for (const route of routes) {
      const params = match(route, method, url.pathname);
      if (!params) continue;
      const response = await route.handler(
        new NextRequest(url, { method, headers, body: init?.body as string | undefined }),
        { params: Promise.resolve(params) },
      );
      for (const cookie of response.headers.getSetCookie()) {
        setCookies.push(cookie);
        const [pair = ""] = cookie.split(";");
        const [name = "", ...value] = pair.split("=");
        if (/Max-Age=0/i.test(cookie)) jar.delete(name);
        else jar.set(name, value.join("="));
      }
      return response;
    }
    return new Response(null, { status: 404 });
  };

  return { fetch: deviceFetch, jar, requests, setCookies };
}
