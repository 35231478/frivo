/**
 * Ajuda das provas de permissão e de separação entre empresas (docs/permissoes/varredura-23-12.md): duas empresas
 * fictícias com um registro em cada tabela (tests/robo/seed-isolamento.ts), um usuário de cada perfil pronto e a rota de
 * verdade em cima de um PostgreSQL descartável.
 */
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, SECOES, permissoesTotais, permissoesVazias, type Permissoes } from "@/lib/permissoes";
import { bancoDeTeste } from "./modulos-pg";

const RAIZ = path.resolve(__dirname, "../..");

/** Quem só vê: "Visualizar" em tudo o que tem essa ação, e mais nada */
const soVe = Object.fromEntries(SECOES.flatMap((s) => s.modulos).filter((m) => m.acoes.includes("visualizar")).map((m) => [m.id, { visualizar: true }])) as Permissoes;
export const PERFIS = {
  semNada: { usuario: "semnada", role: "OPERADOR", permissoes: permissoesVazias() },
  soVe: { usuario: "auxiliar", role: "OPERADOR", permissoes: soVe },
  tecnico: { usuario: "tecnico", role: "TECNICO", permissoes: PRESETS.TECNICO },
  supervisor: { usuario: "gestor", role: "OPERADOR", permissoes: PRESETS.SUPERVISOR },
  financeiro: { usuario: "financeiro", role: "OPERADOR", permissoes: PRESETS.FINANCEIRO },
  administrador: { usuario: "", role: "ADMIN", permissoes: permissoesTotais() },
} satisfies Record<string, { usuario: string; role: string; permissoes: Permissoes }>;
export type Perfil = keyof typeof PERFIS;

/** O id da linha daquela tabela na empresa "a" ou "b" (o mesmo nome do seed) */
export const daEmpresa = (k: "a" | "b", modelo: string) => `can${k}0${modelo}`;

/** Entra com o perfil pronto; `muda` acrescenta ou tira ações dele (o perfil que a empresa ajustou) */
export function entrar(sessao: { atual: any }, k: "a" | "b", perfil: Perfil, muda: Permissoes = {}) {
  const p = PERFIS[perfil];
  const permissoes = structuredClone(p.permissoes);
  for (const [m, acoes] of Object.entries(muda)) permissoes[m] = { ...permissoes[m], ...acoes };
  const id = daEmpresa(k, `Usuario${p.usuario}`);
  sessao.atual = { user: { id, name: id, email: `${id}@canario.exemplo`.toLowerCase(), empresaId: daEmpresa(k, "Empresa"), role: p.role, permissoes, tecnicoId: perfil === "tecnico" ? daEmpresa(k, "Tecnico") : null } };
}

/** O banco com as duas empresas */
export function bancoComDuasEmpresas(prefixo: string) {
  const banco = bancoDeTeste(prefixo);
  return {
    get prisma(): any { return banco.prisma; },
    async subir() {
      await banco.subir();
      execFileSync(path.join(RAIZ, "node_modules/.bin/vite-node"), ["--config", "vitest.config.ts", "tests/robo/seed-isolamento.ts"], { cwd: RAIZ, env: process.env, stdio: "pipe" });
    },
    descer: () => banco.descer(),
  };
}

/** A rota de verdade: o status, o texto e o JSON da resposta */
export async function pedir(rota: string, metodo: string, o: { params?: Record<string, string>; corpo?: unknown; busca?: string; form?: FormData } = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(`http://localhost/api/x${o.busca ?? ""}`, {
    method: metodo, ...(o.form ? { body: o.form } : { headers: { "Content-Type": "application/json" }, body: o.corpo === undefined ? undefined : JSON.stringify(o.corpo) }),
  });
  const res: Response = await (mod as any)[metodo](req, { params: Promise.resolve(o.params ?? {}) });
  const texto = Buffer.from(await res.arrayBuffer()).toString("utf8");
  let json: any = null;
  try { json = JSON.parse(texto); } catch { /* arquivo */ }
  return { status: res.status, texto, json };
}
