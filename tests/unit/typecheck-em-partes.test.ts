/**
 * A checagem de tipos em partes (scripts/typecheck.mjs) acha os mesmos erros do `tsc --noEmit` inteiro: num projeto
 * pequeno, com erro em arquivos de partes diferentes, com qualquer número de partes. Arquivo fora de todas as partes reprova.
 */
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import ts from "typescript";
import { afterAll, describe, expect, it } from "vitest";
import { AVISO, avisosDePeso, conferirParte, dividir, foraDasPartes, lerConfig, PARTES, valeParaTudo } from "../../scripts/typecheck.mjs";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tipos-"));
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));
const grava = (nome: string, texto: string) => fs.writeFileSync(path.join(dir, nome), texto);
const resumo = (erros: readonly ts.Diagnostic[]) => erros.map((e) => `${path.basename(e.file?.fileName ?? "-")} ${e.code}`).sort();

describe("checagem de tipos em partes", () => {
  it("todo arquivo cai em exatamente uma parte", () => {
    const arquivos = Array.from({ length: 11 }, (_, i) => `pasta/${i}.${i % 4 ? "ts" : "d.ts"}`);
    for (const n of [1, 2, PARTES, 20]) {
      const partes = dividir(arquivos, n) as string[][];
      expect(partes.flat().sort()).toEqual([...arquivos].sort());
      expect(partes).toHaveLength(n);
    }
  });

  it("os erros são os mesmos da checagem inteira: uso errado do tipo de outro arquivo, sintaxe, import que falta e global repetido", () => {
    grava("tsconfig.json", JSON.stringify({ compilerOptions: { strict: true, target: "ES2022", module: "esnext", moduleResolution: "bundler", types: [], skipLibCheck: true }, include: ["*.ts"] }));
    grava("a.ts", "export interface A { nome: string }\nexport const a: A = { nome: 'x' };\n");
    grava("b.ts", "import { a } from './a';\nexport const b: number = a.nome;\n");
    grava("c.ts", "import { falta } from './a';\nexport const c = falta;\n");
    grava("d.ts", "const repetida = 1;\n");
    grava("e.ts", "const repetida = 2;\n");
    grava("f.ts", "import { b } from './b';\nexport const f = b.toFixed(;\n");
    grava("z.ts", "import type { A } from './a';\nexport const z: A = {};\n");
    const config = lerConfig(path.join(dir, "tsconfig.json"));
    const inteiro = resumo(ts.getPreEmitDiagnostics(ts.createProgram(config)));
    expect(inteiro).toEqual(expect.arrayContaining(["b.ts 2322", "c.ts 2305", "d.ts 2451", "e.ts 2451", "f.ts 1005", "z.ts 2741"]));
    for (const n of [1, 2, PARTES, 9]) {
      const juntos = Array.from({ length: n }, (_, i) => conferirParte(config, i + 1, n).erros as ts.Diagnostic[]).flat();
      expect(resumo(juntos), `${n} partes`).toEqual(inteiro);
    }
  });

  it("o que vale para o projeto inteiro entra em todas as partes: global declarado num módulo e pacote ampliado, sem ninguém importar", () => {
    const pasta = fs.mkdtempSync(path.join(dir, "globais-")), poe = (nome: string, texto: string) => fs.writeFileSync(path.join(pasta, nome), texto);
    poe("tsconfig.json", JSON.stringify({ compilerOptions: { strict: true, target: "ES2022", module: "esnext", moduleResolution: "bundler", types: [], allowJs: true }, include: ["*.ts"] }));
    poe("a.ts", "export const a: number = daCasa;\n");
    poe("b.ts", "import type { Base } from './base';\nexport const b: Base = { nome: 'x' };\n");
    poe("base.ts", "export interface Base { nome: string }\n");
    poe("y.ts", "import './base';\ndeclare module './base' { interface Base { idade: number } }\n");
    poe("z.ts", "export {};\ndeclare global { var daCasa: string }\n");
    // Fora do tsconfig.json, só por import
    poe("ajuda.mjs", "export const soma = (a, b) => a + ;\n");
    poe("zz.ts", "import { soma } from './ajuda.mjs';\nexport const s = soma(1, 2);\n");
    const config = lerConfig(path.join(pasta, "tsconfig.json"));
    const inteiro = resumo(ts.getPreEmitDiagnostics(ts.createProgram(config)));
    expect(inteiro).toEqual(expect.arrayContaining(["a.ts 2322", "ajuda.mjs 1109", "b.ts 2741"]));
    for (const n of [1, 3, 7]) {
      const juntos = Array.from({ length: n }, (_, i) => conferirParte(config, i + 1, n).erros as ts.Diagnostic[]).flat();
      expect(resumo(juntos), `${n} partes`).toEqual(inteiro);
    }
    expect([["x.d.ts", "export {}"], ["x.ts", "const a = 1;"], ["x.ts", "export {};\n  declare global {}"]].map(([f, t]) => valeParaTudo(f, t))).toEqual([true, true, true]);
    expect(valeParaTudo("x.ts", "import a from 'a';\nexport const b = a;")).toBe(false);
  });

  it("o que cresceu avisa: memória, tipos do projeto e um arquivo sozinho", () => {
    const parte = (mb: number, tipos: number, doArquivo = 10) => ({ mb, tipos, peso: [["tests/a.ts", doArquivo]] });
    expect(avisosDePeso([parte(AVISO.picoMb, AVISO.tipos - 5), parte(100, 5)])).toEqual([]);
    expect(avisosDePeso([parte(AVISO.picoMb + 1, 5)])).toEqual([expect.stringContaining("MB, acima de")]);
    expect(avisosDePeso([parte(100, AVISO.tipos), parte(100, 1)])).toEqual([expect.stringContaining("tipos, acima de")]);
    // O teste que criou 1,9 milhão de tipos sozinho (#2682) apareceria aqui
    expect(avisosDePeso([parte(100, 5, 1_868_157)])).toEqual([expect.stringContaining("tests/a.ts sozinho criou 1.868.157 tipos")]);
  });

  it("arquivo fora de todas as partes reprova, e arquivo em duas também", () => {
    grava("solto.ts", "export const solto: number = 'x';\n");
    const config = lerConfig(path.join(dir, "tsconfig.json"));
    const esquece = (arquivos: string[], n?: number) => (dividir(arquivos, n) as string[][]).map((g) => g.filter((f) => !f.endsWith("solto.ts")));
    for (const parte of [1, 2, 3]) expect(() => conferirParte(config, parte, 3, esquece)).toThrow(/1 arquivo\(s\) fora da divisão: .*solto\.ts/);
    const repete = (arquivos: string[], n?: number) => (dividir(arquivos, n) as string[][]).map((g, i) => (i ? g : [...g, arquivos.find((f) => f.endsWith("solto.ts"))!]));
    const todos = config.rootNames as string[];
    expect(foraDasPartes(todos, repete(todos, 3)).map((f: string) => path.basename(f))).toEqual(["solto.ts"]);
    expect(foraDasPartes(todos, dividir(todos, 3))).toEqual([]);
  });

  it("o comando reprova com erro em qualquer parte, e passa sem nenhum", () => {
    const pasta = fs.mkdtempSync(path.join(dir, "cmd-")), script = path.join(process.cwd(), "scripts/typecheck.mjs");
    const roda = () => spawnSync(process.execPath, [script], { cwd: pasta, encoding: "utf8", env: { ...process.env, FRIVO_TIPOS_PROCESSOS: "3" } });
    fs.writeFileSync(path.join(pasta, "tsconfig.json"), JSON.stringify({ compilerOptions: { strict: true, target: "ES2022", types: [] }, include: ["*.ts"] }));
    for (const f of ["a", "b", "c"]) fs.writeFileSync(path.join(pasta, `${f}.ts`), "export const x: number = 1;\n");
    expect(roda()).toMatchObject({ status: 0, stdout: expect.stringContaining("[tipos] Sem erros") });
    for (const f of ["a", "c"]) {
      fs.writeFileSync(path.join(pasta, `${f}.ts`), "export const x: number = 'a';\n");
      const r = roda();
      expect(r.status, f).toBe(1);
      expect(r.stderr).toContain(`${f}.ts(1,14): error TS2322`);
      fs.writeFileSync(path.join(pasta, `${f}.ts`), "export const x: number = 1;\n");
    }
    // Sem memória para terminar, reprova também
    const morto = spawnSync(process.execPath, ["--max-old-space-size=20", script], { cwd: pasta, encoding: "utf8" });
    expect(morto.status).not.toBe(0);
  }, 120_000);

  it("no projeto, todo arquivo .ts e .tsx do repositório é conferido, e em uma parte só", () => {
    const raiz = process.cwd(), { rootNames, options } = lerConfig(path.join(raiz, "tsconfig.json"));
    expect(options).toMatchObject({ strict: true, noEmit: true });
    const partes = (dividir(rootNames as string[]) as string[][]).map((p) => p.map((f) => path.relative(raiz, f)));
    expect(partes).toHaveLength(PARTES);
    const noGit = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "*.ts", "*.tsx"], { cwd: raiz, encoding: "utf8", maxBuffer: 1 << 26 })
      .split("\n").filter((f) => f && fs.existsSync(path.join(raiz, f)) && !f.split("/").some((p) => p.startsWith(".")));
    const doGit = new Set(noGit);
    expect(noGit.length).toBeGreaterThan(8000);
    expect(foraDasPartes(noGit, partes.map((p) => p.filter((f) => doGit.has(f))))).toEqual([]);
  }, 60_000);
});
