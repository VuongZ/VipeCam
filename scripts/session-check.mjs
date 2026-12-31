// Run after next build with a migrated, seeded TEST_DATABASE_URL.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { hashPassword } from "better-auth/crypto";
import { Pool } from "pg";
import { testDatabaseUrl } from "./test-environment.mjs";

const base = "http://127.0.0.1:3197";
const pool = new Pool({ connectionString: testDatabaseUrl });
const id = randomUUID();
const email = id + "@example.invalid";
const password = randomBytes(24).toString("hex");

async function withServer(secret, check) {
  const server = spawn(
    process.execPath,
    [
      "node_modules/next/dist/bin/next",
      "start",
      "-H",
      "127.0.0.1",
      "-p",
      "3197",
    ],
    {
      env: {
        ...process.env,
        NODE_ENV: "production",
        DATABASE_URL: testDatabaseUrl,
        BETTER_AUTH_SECRET: secret,
        AUTH_SECRET: "",
        BETTER_AUTH_SECRETS: "",
        BETTER_AUTH_URL: base,
        NEXT_PUBLIC_APP_URL: base,
      },
      windowsHide: true,
      stdio: ["ignore", "pipe", "inherit"],
    },
  );
  const exited = once(server, "exit");
  try {
    await Promise.race([
      new Promise((resolve) =>
        server.stdout.on("data", (s) => {
          if (/Ready in|Ready on/i.test(s.toString())) resolve();
        }),
      ),
      exited.then(() => {
        throw new Error("Next exited before ready");
      }),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error("Next timeout")), 30000).unref(),
      ),
    ]);
    await check();
  } finally {
    server.kill();
    await exited;
  }
}

async function page(path, cookie = "") {
  const res = await fetch(base + path, {
    redirect: "manual",
    headers: { cookie },
  });
  const html = (await res.text()).replaceAll('\\"', '"');
  assert.ok([200, 307].includes(res.status), path + " " + res.status);
  assert.ok(!/"digest":"\d+"/.test(html), path + " failed during render");
  return res.headers.get("location") || html;
}

async function redirected(path, target, cookie) {
  const result = await page(path, cookie);
  assert.ok(
    result === target ||
      result.includes("NEXT_REDIRECT;replace;" + target + ";"),
    path,
  );
}

try {
  // Even an unavailable auth backend must not break anonymous redirects.
  await withServer("", async () => {
    for (const path of ["/account", "/rentals", "/admin"])
      await redirected(path, "/login");
  });
  console.log("Anonymous redirects passed with auth unavailable");
  await withServer(randomBytes(32).toString("hex"), async () => {
    await pool.query(
      "insert into users(id,name,email,role) values($1,$1,$2,'ADMIN')",
      [id, email],
    );
    await pool.query(
      "insert into auth_accounts(id,account_id,provider_id,user_id,password) values($1,$2,'credential',$2,$3)",
      [randomUUID(), id, await hashPassword(password)],
    );
    const login = await fetch(base + "/api/auth/sign-in/email", {
      method: "POST",
      headers: { "Content-Type": "application/json", origin: base },
      body: JSON.stringify({ email, password }),
    });
    assert.equal(login.status, 200);
    const cookie = login.headers
      .getSetCookie()
      .map((s) => s.split(";")[0])
      .join("; ");
    assert.ok(cookie.includes("session_token="));
    await Promise.all([
      redirected("/admin", "/login"),
      redirected("/account", "/login", "better-auth.session_token=invalid"),
      page("/account", cookie).then((html) => assert.ok(html.includes(id))),
      page("/admin", cookie).then((html) =>
        assert.ok(html.includes("admin-sidebar")),
      ),
    ]);
    await pool.query("update users set role='CUSTOMER' where id=$1", [id]);
    await redirected("/admin", "/account", cookie);
    await pool.query("delete from sessions where user_id=$1", [id]);
    await redirected("/account", "/login", cookie);
    console.log("Concurrent sessions, role change and revocation passed");
  });
} finally {
  await pool.query("delete from users where id=$1", [id]);
  await pool.end();
}
