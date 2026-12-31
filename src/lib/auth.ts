import { betterAuth } from "better-auth";
import { getSessionCookie } from "better-auth/cookies";
import { cache } from "react";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { z } from "zod";
import { APIError } from "better-auth/api";
import { zaloPhoneSchema } from "@/validators";
function validPhone(value: unknown) {
  const parsed = zaloPhoneSchema.safeParse(value);
  if (!parsed.success)
    throw new APIError("BAD_REQUEST", {
      message: parsed.error.issues[0].message,
    });
  return parsed.data;
}
function createAuth() {
  return betterAuth({
    database: drizzleAdapter(db, { provider: "pg", schema }),
    baseURL: process.env.BETTER_AUTH_URL,
    // The local dev server is bound to 127.0.0.1; accept both loopback names.
    trustedOrigins:
      process.env.NODE_ENV === "development"
        ? ["http://localhost:3000", "http://127.0.0.1:3000"]
        : [],
    secret: process.env.BETTER_AUTH_SECRET,
    advanced: {
      ipAddress: {
        ipAddressHeaders: ["cf-connecting-ip", "x-forwarded-for"],
      },
    },
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 10,
      maxPasswordLength: 128,
    },
    databaseHooks: {
      user: {
        create: {
          before: async (data) => ({
            data: {
              ...data,
              name: z.string().trim().min(1).max(250).parse(data.name),
              // Existing accounts stay nullable; all newly registered customers must supply Zalo.
              ...(data.role === "ADMIN"
                ? {}
                : { phone: validPhone(data.phone) }),
            },
          }),
        },
        update: {
          before: async (data) => ({
            data: {
              ...data,
              ...(data.name === undefined
                ? {}
                : { name: z.string().trim().min(1).max(250).parse(data.name) }),
              ...(data.phone === undefined
                ? {}
                : { phone: validPhone(data.phone) }),
            },
          }),
        },
      },
    },
    user: {
      additionalFields: {
        role: {
          type: "string",
          required: false,
          defaultValue: "CUSTOMER",
          input: false,
        },
        phone: { type: "string", required: false },
      },
    },
    rateLimit: {
      enabled: true,
      storage: "database",
      window: 60,
      max: 60,
      customRules: {
        "/sign-in/email": { window: 60, max: 8 },
        "/sign-up/email": { window: 60, max: 5 },
      },
    },
    plugins: [nextCookies()],
  });
}
type Auth = ReturnType<typeof createAuth>;
// Better Auth retains its async initialization promise. Never share a failed
// initialization or the first request's context across Worker requests.
export const getAuth = cache(createAuth);
export const auth = new Proxy({} as Auth, {
  get(_target, property) {
    const target = getAuth();
    const value = Reflect.get(target, property, target);
    return typeof value === "function" ? value.bind(target) : value;
  },
});
// Layout and page share one verification per render. Cookie presence alone
// never grants access: Better Auth verifies the signature and stored session.
export const getSession = cache(async () => {
  const requestHeaders = await headers();
  if (!getSessionCookie(requestHeaders)) return null;
  return getAuth().api.getSession({ headers: requestHeaders });
});
export async function requireUser() {
  const session = await getSession();
  if (!session) redirect("/login");
  return session.user;
}
export async function requireAdmin() {
  const user = await requireUser();
  if (user.role !== "ADMIN") redirect("/account");
  return user;
}
