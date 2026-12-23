// O passo do Playwright na CI (.github/actions/playwright): limite por tentativa, segunda por outro espelho, cache.
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const SCRIPT = join(process.cwd(), ".github/actions/playwright/instalar.sh");
const pastas: string[] = [];

/** Roda o script com npm, node, sudo e apt de mentira; `node` do teste decide o que cada chamada faz */
function rodar(node: string, limite = 30) {
  const d = mkdtempSync(join(tmpdir(), "ci-playwright-"));
  pastas.push(d);
  const bin = join(d, "bin"), apt = join(d, "apt"), log = join(d, "log");
  mkdirSync(bin); mkdirSync(join(apt, "apt.conf.d"), { recursive: true });
  writeFileSync(join(apt, "apt-mirrors.txt"), "http://azure.archive.ubuntu.com/ubuntu/\tpriority:1\n");
  writeFileSync(log, "");
  const falso = (nome: string, corpo: string) => { writeFileSync(join(bin, nome), `#!/bin/bash\n${corpo}\n`); chmodSync(join(bin, nome), 0o755); };
  falso("sudo", 'exec "$@"');
  falso("npm", `echo "npm $*" >> "${log}"`);
  falso("apt-get", `echo "apt-get $*" >> "${log}"`);
  falso("dpkg", `echo "dpkg $*" >> "${log}"`);
  falso("node", `echo "node $*" >> "${log}"; espelho=$(cat "${apt}/apt-mirrors.txt")\n${node}`);
  const inicio = Date.now();
  const r = spawnSync("bash", [SCRIPT], {
    encoding: "utf8",
    env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, HOME: d, APT: apt, LIMITE: String(limite), VERSAO: "1.63.0", NAVEGADORES: "chromium webkit", PACOTES: "poppler-utils" },
  });
  return { d, apt, codigo: r.status, saida: r.stdout + r.stderr, chamadas: readFileSync(log, "utf8").trim().split("\n"), ms: Date.now() - inicio };
}

describe("Playwright na CI", () => {
  afterEach(() => { for (const p of pastas.splice(0)) rmSync(p, { recursive: true, force: true }); });

  it("rede boa: uma tentativa, com os navegadores e os pacotes", () => {
    const r = rodar("exit 0");
    expect(r.codigo, r.saida).toBe(0);
    expect(r.chamadas).toEqual([
      "npm i --no-save playwright@1.63.0",
      "node node_modules/playwright/cli.js install chromium webkit",
      "node node_modules/playwright/cli.js install-deps chromium webkit",
      "apt-get install -y --no-install-recommends poppler-utils",
    ]);
    expect(readFileSync(join(r.apt, "apt.conf.d/99playwright"), "utf8")).toContain(`Dir::Cache::archives "${r.d}/pacotes-apt";`);
    expect(existsSync(join(r.d, "pacotes-apt"))).toBe(true);
  });

  it("espelho lento: a tentativa é encerrada no limite e a segunda usa outro espelho", () => {
    const r = rodar('case "$*" in *install-deps*) case "$espelho" in *azure*) sleep 60;; esac;; esac', 2);
    expect(r.codigo, r.saida).toBe(0);
    expect(r.ms).toBeLessThan(20_000);
    expect(r.saida).toContain("tentando de novo por outro espelho");
    expect(readFileSync(join(r.apt, "apt-mirrors.txt"), "utf8")).toContain("http://archive.ubuntu.com/ubuntu/");
    expect(r.chamadas.filter((c) => c.includes("install-deps"))).toHaveLength(2);
    expect(r.chamadas).toContain("dpkg --configure -a");
  }, 30_000);

  it("falhou nas duas: o passo falha, sem uma terceira", () => {
    const r = rodar("exit 1");
    expect(r.codigo).toBe(1);
    expect(r.chamadas.filter((c) => c.startsWith("npm"))).toHaveLength(2);
  });

  it("todo job com navegador usa a ação, com limite de tempo", () => {
    const fluxo = readFileSync(".github/workflows/robo-varredura.yml", "utf8");
    expect(fluxo).not.toMatch(/playwright install/);
    expect(fluxo.match(/timeout-minutes: 12\n\s+uses: \.\/\.github\/actions\/playwright/g)).toHaveLength(2);
  });
});
