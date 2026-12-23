import { INBOX_PORT } from "./constants";

// Someone using the pages of a test install (cloud-server.ts) the way a
// browser without JavaScript would: fetched, and their forms posted.

let ipN = 1;

export function formOf(html: string): string {
  const form = /<form[\s\S]*?<\/form>/.exec(html)?.[0];
  if (!form) throw new Error("No form on the page.");
  return form;
}

// A person's browser, as far as cookies go.
export class Person {
  cookies = new Map<string, string>();
  constructor(
    public base: string,
    public email: string,
    public ip = `10.1.0.${ipN++}`,
  ) {}
  async fetch(path: string, init: RequestInit = {}) {
    const res = await fetch(new URL(path, this.base), {
      redirect: "manual",
      ...init,
      headers: { origin: this.base, "x-forwarded-for": this.ip, cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; "), ...(init.headers as Record<string, string>) },
    });
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(";");
      const at = pair.indexOf("=");
      this.cookies.set(pair.slice(0, at), pair.slice(at + 1));
    }
    return res;
  }
  async page(path: string) {
    const res = await this.fetch(path);
    return { status: res.status, location: res.headers.get("location"), html: (await res.text()).replace(/<!-- -->/g, "").replace(/<script[\s\S]*?<\/script>/g, "") };
  }
  async signIn() {
    const sent = await this.fetch("/api/auth/email-otp/send-verification-otp", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: this.email, type: "sign-in" }) });
    if (!sent.ok) return sent;
    let otp = "";
    for (let i = 0; i < 40 && !otp; i++) {
      otp = await (await fetch(`http://localhost:${INBOX_PORT}/${encodeURIComponent(this.email)}`)).text();
      if (!otp) await new Promise((r) => setTimeout(r, 50));
    }
    return this.fetch("/api/auth/sign-in/email-otp", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: this.email, otp }) });
  }
  // Fills the form on the page and presses Allow or Cancel.
  async answer(link: string, press: "allow" | "cancel", fields: Record<string, string>) {
    const { html } = await this.page(link);
    return this.post(link, formOf(html), press, fields);
  }
  async post(link: string, form: string, press: "allow" | "cancel", fields: Record<string, string>) {
    const body = new FormData();
    const button = [...form.matchAll(/<button[^>]*name="(\$ACTION[^"]*)"[^>]*>/g)].map((m) => m[1]);
    for (const m of form.matchAll(/<input[^>]*>/g)) {
      const at = (k: string) => new RegExp(`${k}="([^"]*)"`).exec(m[0])?.[1];
      const name = at("name");
      if (name && at("type") === "hidden" && !(press === "cancel" && name.startsWith("$ACTION"))) body.append(name, at("value") ?? "");
      if (name === "connection_id" && / checked=/.test(m[0])) body.set(name, at("value") ?? "");
    }
    if (press === "cancel") body.append(button[0] ?? "", "");
    for (const [k, v] of Object.entries(fields)) body.set(k, v);
    const res = await this.fetch(link, { method: "POST", body });
    return res.headers.get("location") ?? `${res.status}`;
  }
}
