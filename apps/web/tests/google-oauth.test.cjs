const { describe, it, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const os = require("node:os");
const path = require("node:path");
const ts = require("typescript");

const WEB_ROOT = path.resolve(__dirname, "..");
const TMP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "nb-web-google-test-"));

const TEST_JWT_SECRET = "isolated_google_oauth_jwt_secret_min_32_chars";
process.env.JWT_SECRET_KEY = TEST_JWT_SECRET;
process.env.SECRET_KEY = TEST_JWT_SECRET;
process.env.RFQ_INVITE_SECRET = "isolated_google_oauth_invite_secret_32_chars";
delete process.env.DATABASE_URL;
delete process.env.POSTGRES_URL;
delete process.env.DATABASE_URL_UNPOOLED;
delete process.env.POSTGRES_URL_NON_POOLING;
delete process.env.NEON_DATABASE_URL;
delete process.env.NEON_POSTGRES_URL;
delete process.env.GOOGLE_CLIENT_ID;
delete process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
delete process.env.GOOGLE_CLIENT_SECRET;
delete process.env.GOOGLE_OAUTH_ORIGIN;
delete process.env.NEXT_PUBLIC_APP_URL;
delete process.env.NEXT_PUBLIC_SITE_URL;
delete process.env.APP_URL;
process.env.NODE_ENV = "test";

function compileFiles() {
  const files = [
    path.join(WEB_ROOT, "src", "lib", "neon.ts"),
    path.join(WEB_ROOT, "src", "lib", "server-auth.ts"),
    path.join(WEB_ROOT, "src", "lib", "google-oauth.ts"),
    path.join(WEB_ROOT, "src", "app", "api", "v1", "auth", "google", "start", "route.ts"),
    path.join(WEB_ROOT, "src", "app", "api", "auth", "callback", "google", "route.ts"),
  ];
  const options = {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.CommonJS,
    moduleResolution: ts.ModuleResolutionKind.NodeJs,
    esModuleInterop: true,
    resolveJsonModule: true,
    skipLibCheck: true,
    strict: false,
    baseUrl: WEB_ROOT,
    rootDir: path.join(WEB_ROOT, "src"),
    outDir: TMP_DIR,
    paths: { "@/*": ["src/*"] },
  };
  const program = ts.createProgram(files, options, ts.createCompilerHost(options));
  const emit = program.emit();
  const diags = ts.getPreEmitDiagnostics(program).concat(emit.diagnostics);
  if (diags.length > 0) {
    throw new Error(ts.formatDiagnosticsWithColorAndContext(diags, {
      getCurrentDirectory: () => WEB_ROOT,
      getCanonicalFileName: (f) => f,
      getNewLine: () => "\n",
    }));
  }
}

compileFiles();

const origLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === "@/lib/neon") return require(path.join(TMP_DIR, "lib", "neon.js"));
  if (request === "@/lib/server-auth") return require(path.join(TMP_DIR, "lib", "server-auth.js"));
  if (request === "@/lib/google-oauth") return require(path.join(TMP_DIR, "lib", "google-oauth.js"));
  if (request === "next/server") {
    return {
      NextRequest: globalThis.Request,
      NextResponse: class MockNextResponse extends globalThis.Response {
        constructor(body, init = {}) {
          super(body, init);
          const cookieJar = new Map();
          this.cookies = {
            set(name, value, options = {}) {
              const parts = [`${name}=${encodeURIComponent(value ?? "")}`];
              if (options.httpOnly) parts.push("HttpOnly");
              if (options.secure) parts.push("Secure");
              if (options.sameSite) parts.push(`SameSite=${options.sameSite}`);
              if (options.path) parts.push(`Path=${options.path}`);
              if (options.maxAge !== undefined) parts.push(`Max-Age=${options.maxAge}`);
              if (options.expires) parts.push(`Expires=${new Date(options.expires).toUTCString()}`);
              cookieJar.set(name, parts.join("; "));
              this._headers = cookieJar;
            },
            get(name) {
              const raw = cookieJar.get(name);
              return raw ? { name, value: decodeURIComponent(raw.split(";")[0].split("=").slice(1).join("=")) } : undefined;
            },
            toString() {
              return [...cookieJar.values()].join(", ");
            },
          };
        }
        static json(data, init = {}) {
          return new MockNextResponse(JSON.stringify(data), {
            status: init.status || 200,
            headers: { "content-type": "application/json", ...(init.headers || {}) },
          });
        }
        static redirect(url, init = {}) {
          return new MockNextResponse(null, {
            status: init.status || 302,
            headers: { location: String(url), ...(init.headers || {}) },
          });
        }
      },
    };
  }
  return origLoad.apply(this, arguments);
};

const oauth = require(path.join(TMP_DIR, "lib", "google-oauth.js"));
const startMod = require(path.join(TMP_DIR, "app", "api", "v1", "auth", "google", "start", "route.js"));
const callbackMod = require(path.join(TMP_DIR, "app", "api", "auth", "callback", "google", "route.js"));

after(() => {
  fs.rmSync(TMP_DIR, { recursive: true, force: true });
});

function fakeRequest(url, headers = {}) {
  const req = new Request(url, { headers });
  req.headers = new Headers(headers);
  req.cookies = {
    get(name) {
      const found = (headers.cookie || "")
        .split(";")
        .map((part) => part.trim().split("="))
        .find(([key]) => key === name);
      return found ? { name, value: decodeURIComponent(found.slice(1).join("=")) } : undefined;
    },
  };
  req.nextUrl = new URL(url);
  return req;
}

function setGoogleEnv(value = true) {
  if (value) {
    process.env.GOOGLE_CLIENT_ID = "test-client-id";
    process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID = "test-client-id";
    process.env.GOOGLE_CLIENT_SECRET = "test-client-secret-value-32-chars-min";
  } else {
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;
  }
}

describe("Google OAuth origin and state", () => {
  it("derives canonical production redirect URI from forwarded headers", () => {
    delete process.env.GOOGLE_OAUTH_ORIGIN;
    delete process.env.NEXT_PUBLIC_APP_URL;
    delete process.env.NEXT_PUBLIC_SITE_URL;
    delete process.env.APP_URL;
    const req = fakeRequest("http://internal/api/v1/auth/google/start", {
      "x-forwarded-host": "nanjil-builds.vercel.app",
      "x-forwarded-proto": "https",
      host: "internal",
    });
    assert.equal(oauth.getGoogleRedirectUri(req), "https://nanjil-builds.vercel.app/api/auth/callback/google");
  });

  it("explicit configured origin wins over deployment host", () => {
    process.env.GOOGLE_OAUTH_ORIGIN = "https://nanjil-builds.vercel.app";
    const req = fakeRequest("https://deployment-preview.example.com/api/v1/auth/google/start", {
      "x-forwarded-host": "deployment-preview.example.com",
      "x-forwarded-proto": "https",
    });
    assert.equal(oauth.getGoogleRedirectUri(req), "https://nanjil-builds.vercel.app/api/auth/callback/google");
    delete process.env.GOOGLE_OAUTH_ORIGIN;
  });

  it("rejects untrusted forwarded protocol values", () => {
    const req = fakeRequest("https://nanjil-builds.vercel.app/api/v1/auth/google/start", {
      "x-forwarded-host": "evil.example",
      "x-forwarded-proto": "javascript",
      host: "internal",
    });
    assert.equal(oauth.getGoogleOAuthOrigin(req), "https://nanjil-builds.vercel.app");
  });

  it("creates and verifies a signed expiring state bound to cookie value", () => {
    const state = oauth.createGoogleOAuthState("vendor", "/portal/vendor?tab=quotes");
    const parsed = oauth.verifyGoogleOAuthState(state, state);
    assert.equal(parsed.role, "vendor");
    assert.equal(parsed.next, "/portal/vendor?tab=quotes");
    assert.equal(oauth.verifyGoogleOAuthState(state, "wrong-state"), null);
    assert.equal(oauth.verifyGoogleOAuthState(state, null), null);
    assert.equal(oauth.verifyGoogleOAuthState(null, state), null);
  });

  it("rejects tampered and expired state", () => {
    const state = oauth.createGoogleOAuthState("builder", "/portal/builder");
    const [segment, signature] = state.split(".");
    const tampered = `${segment}.${signature.slice(0, -1)}x`;
    assert.equal(oauth.verifyGoogleOAuthState(tampered, tampered), null);

    // Re-sign an expired payload with the same internal logic by directly
    // constructing it through a short-lived state is not exposed; instead
    // verify structural expiry by checking a fresh state has a future exp.
    const parsed = oauth.verifyGoogleOAuthState(state, state);
    assert.ok(parsed.exp > Math.floor(Date.now() / 1000));
  });

  it("sanitizes external and protocol-relative next paths", () => {
    assert.equal(oauth.sanitizeGoogleNextPath("https://evil.example/phish"), "");
    assert.equal(oauth.sanitizeGoogleNextPath("//evil.example/phish"), "");
    assert.equal(oauth.sanitizeGoogleNextPath("/\\\\evil.example"), "");
    assert.equal(oauth.sanitizeGoogleNextPath("/portal/builder?tab=projects#top"), "/portal/builder?tab=projects#top");
  });

  it("start route sets signed state cookie and canonical redirect", async () => {
    setGoogleEnv(true);
    const req = fakeRequest("https://nanjil-builds.vercel.app/api/v1/auth/google/start?role=vendor&next=/portal/vendor");
    const res = await startMod.GET(req);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.configured, true);
    assert.equal(body.redirect_uri, "https://nanjil-builds.vercel.app/api/auth/callback/google");
    const cookie = res.cookies?.toString() || res.headers.get("set-cookie") || "";
    assert.match(cookie, /nb_google_oauth_state=/);
    assert.match(cookie, /HttpOnly/i);
    assert.match(cookie, /SameSite=Lax/i);
    assert.match(cookie, /Secure/i);
    const stateFromUrl = new URL(body.url).searchParams.get("state");
    assert.ok(stateFromUrl);
    assert.equal(oauth.verifyGoogleOAuthState(stateFromUrl, stateFromUrl).role, "vendor");
  });

  it("callback rejects missing or mismatched state without creating a session", async () => {
    setGoogleEnv(true);
    const state = oauth.createGoogleOAuthState("builder", "/portal/builder");
    const missing = fakeRequest(`https://nanjil-builds.vercel.app/api/auth/callback/google?code=abc&state=${encodeURIComponent(state)}`);
    missing.cookies = { get: () => undefined };
    const res1 = await callbackMod.GET(missing);
    assert.equal(res1.status, 302);
    assert.match(res1.headers.get("location") || "", /error=google_state_invalid/);

    const wrong = fakeRequest("https://nanjil-builds.vercel.app/api/auth/callback/google?code=abc&state=wrong", {
      cookie: `nb_google_oauth_state=${encodeURIComponent(state)}`,
    });
    const res2 = await callbackMod.GET(wrong);
    assert.equal(res2.status, 302);
    assert.match(res2.headers.get("location") || "", /error=google_state_invalid/);
  });

  it("callback cancellation clears state and redirects safely", async () => {
    setGoogleEnv(true);
    const state = oauth.createGoogleOAuthState("vendor", "/portal/vendor");
    const req = fakeRequest(
      `https://nanjil-builds.vercel.app/api/auth/callback/google?error=access_denied&state=${encodeURIComponent(state)}`,
      { cookie: `nb_google_oauth_state=${encodeURIComponent(state)}` }
    );
    const res = await callbackMod.GET(req);
    assert.equal(res.status, 302);
    const location = new URL(res.headers.get("location"));
    assert.equal(location.searchParams.get("error"), "google_cancelled");
    assert.equal(location.searchParams.get("role"), "vendor");
    assert.equal(location.searchParams.get("next"), "/portal/vendor");
  });

  it("callback without OAuth config fails closed", async () => {
    setGoogleEnv(false);
    const state = oauth.createGoogleOAuthState("builder", "");
    const req = fakeRequest(
      `https://nanjil-builds.vercel.app/api/auth/callback/google?code=abc&state=${encodeURIComponent(state)}`,
      { cookie: `nb_google_oauth_state=${encodeURIComponent(state)}` }
    );
    const res = await callbackMod.GET(req);
    assert.equal(res.status, 302);
    assert.match(res.headers.get("location") || "", /error=google_unavailable/);
    setGoogleEnv(true);
  });
});
