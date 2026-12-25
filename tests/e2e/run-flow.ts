import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { E2E_POSTGRES } from "./constants";

// Runs one of the flow scripts from a browser test, so CI covers it. It makes
// its own database on the browser tests' Postgres (tests/e2e/flow-setup.ts).
export async function flowOutput(name: string): Promise<string> {
  try {
    const { stdout } = await promisify(execFile)("pnpm", ["exec", "tsx", `tests/e2e/${name}.ts`], {
      timeout: 170_000,
      maxBuffer: 10_000_000,
      env: { ...process.env, FLOW_POSTGRES: E2E_POSTGRES },
    });
    return stdout;
  } catch (err) {
    const e = err as { message?: string; stdout?: string; stderr?: string };
    throw new Error(`${name} failed: ${e.message}\n${e.stdout}\n${e.stderr}`);
  }
}
