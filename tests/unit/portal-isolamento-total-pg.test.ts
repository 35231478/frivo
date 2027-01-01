/**
 * ISOLAMENTO DO PORTAL, num PostgreSQL real (schema descartável): por CLIENTE, por LOCAL e por EMPRESA, em TODA rota.
 *
 * O teste lê do disco todas as telas e APIs do portal, e as de fora que usam a sessão do portal. Rota sem caso aqui (ou
 * método novo sem caso) reprova: quem cria a rota diz o que o contato de fora recebe.
 *
 * O mesmo conjunto (chamado, foto, vídeo, comentário, equipamento, PMOC, laudo, contrato, obra, orçamento, fatura,
 * boleto, nota, pedido de compra, pessoa) existe em quatro lugares, cada um com a marca dele no texto:
 *   S = Unidade Sul do Colégio     N = Unidade Norte do Colégio (outro LOCAL)
 *   V = outro CLIENTE da empresa   E = outra EMPRESA
 * Cinco pessoas entram, cada uma com TODAS as permissões marcadas na ficha: Rui (Usuário de local da Sul), Carlos
 * (Administrador), Paula (sem papel), Vera (Administradora do vizinho) e Eva (Administradora na outra empresa).
 *
 * Para cada pessoa e cada lugar que não é dela, a rota recebe os ids de lá (e a mistura do id dela com o de fora) e:
 *   - responde 400, 403 ou 404 (tela: não encontrada);  - não devolve nenhuma marca de fora;
 *   - não grava nada: o retrato do banco inteiro é o mesmo antes e depois;  - não manda e-mail.
 * E com os ids dela a rota abre: a recusa não é por outro motivo.
 *
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/portal-isolamento-total-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { chaveHojeBR } from "@/lib/fuso";
import { NextRequest } from "next/server";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_portal_isolamento_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const est = vi.hoisted(() => ({ portal: null as any, emails: [] as any[], banco: [] as string[] }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => null) }));
vi.mock("@/lib/auth-portal", async (orig) => ({ ...(await orig<object>()), getPortalSession: vi.fn(async () => est.portal) }));
vi.mock("@/lib/portal-server", async (orig) => ({
  ...(await orig<typeof import("@/lib/portal-server")>()),
  requirePortalSession: vi.fn(async () => { if (!est.portal) throw new Error("NEXT_REDIRECT /portal/login"); return est.portal; }),
}));
vi.mock("@/lib/email", async (orig) => ({ ...(await orig<object>()), enviarEmail: vi.fn(async (e: unknown) => { est.emails.push(e); return { ok: true }; }) }));
// O banco do boleto e a emissora da nota não são chamados: só registram qual documento pediram
const PDF = "data:application/pdf;base64,JVBERi0xLjQK";
vi.mock("@/lib/bancos", async (orig) => ({ ...(await orig<object>()), adaptadorDoBoleto: () => ({ pdf: async (_: string, id: string) => { est.banco.push(id); return PDF; } }) }));
vi.mock("@/lib/nfse/plugnotas", async (orig) => ({
  ...(await orig<object>()), baixarNfse: async (_a: string, _t: string, id: string) => { est.banco.push(id); return { bytes: new Uint8Array([37, 80, 68, 70]), contentType: "application/pdf" }; },
}));
vi.mock("next/navigation", async (orig) => ({
  ...(await orig<typeof import("next/navigation")>()),
  notFound: () => { throw new Error("NEXT_NOT_FOUND"); },
  redirect: (u: string) => { throw new Error(`NEXT_REDIRECT ${u}`); },
  useRouter: () => ({ replace: () => {}, push: () => {}, refresh: () => {} }),
  usePathname: () => "/portal",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("next/headers", async (orig) => ({
  ...(await orig<object>()), headers: async () => new Headers({ host: "localhost" }), cookies: async () => ({ get: () => undefined, getAll: () => [], has: () => false, set: () => {}, delete: () => {} }),
}));
vi.mock("next/server", async (orig) => ({ ...(await orig<object>()), after: (fn: () => void) => { void fn; } }));
vi.mock("@/lib/push/eventos", async (orig) => ({ ...(await orig<object>()), agendarPush: () => {} }));

vi.setConfig({ testTimeout: 120_000 });

const TODAS = { verOS: true, abrirChamados: true, verDocumentos: true, verEquipamentos: true, verFinanceiro: true, verBoletos: true, aprovarMedicoes: true, verValores: true, enviarPedidoCompra: true };
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

/* ───────── Os lugares e as pessoas ───────── */

type Lugar = "S" | "N" | "V" | "E";
/** O que é do cliente inteiro (fatura, boleto, nota, pedido de compra) não tem local: S e N dividem o mesmo */
type Dono = "T" | "V" | "E";
const donoDe = (l: Lugar): Dono => (l === "S" || l === "N" ? "T" : l);
const MARCA: Record<Lugar | "T", string> = { S: "MARCASUL", N: "MARCANORTE", T: "MARCATODO", V: "MARCAVIZINHO", E: "MARCAOUTRAEMPRESA" };
const ONDE: Record<Lugar, { e: string; c: string; u: string }> = {
  S: { e: "e1", c: "c1", u: "un-S" }, N: { e: "e1", c: "c1", u: "un-N" }, V: { e: "e1", c: "c2", u: "un-V" }, E: { e: "e2", c: "c3", u: "un-E" },
};
const LUGARES = Object.keys(ONDE) as Lugar[];
interface Pessoa { id: string; nome: string; e: string; c: string; meus: Lugar[]; papel: "LOCAL" | "ADMINISTRADOR" | null }
const PESSOAS: Pessoa[] = [
  { id: "p-rui", nome: "Rui (Usuário de local da Sul)", e: "e1", c: "c1", meus: ["S"], papel: "LOCAL" },
  { id: "p-carlos", nome: "Carlos (Administrador)", e: "e1", c: "c1", meus: ["S", "N"], papel: "ADMINISTRADOR" },
  { id: "p-paula", nome: "Paula (sem papel)", e: "e1", c: "c1", meus: ["S", "N"], papel: null },
  { id: "p-vera", nome: "Vera (Administradora do vizinho)", e: "e1", c: "c2", meus: ["V"], papel: "ADMINISTRADOR" },
  { id: "p-eva", nome: "Eva (Administradora da outra empresa)", e: "e2", c: "c3", meus: ["E"], papel: "ADMINISTRADOR" },
];
const alheios = (p: Pessoa) => LUGARES.filter((l) => !p.meus.includes(l));
/** As marcas que a pessoa nunca pode receber: a dos lugares de fora e, no Usuário de local, a do cliente inteiro */
const proibidas = (p: Pessoa) => [...alheios(p).map((l) => MARCA[l]), ...(p.papel === "LOCAL" ? [MARCA.T] : [])];

/* ───────── Ler as rotas do disco ───────── */

const PROTEGIDO = "app/(portal)/portal/(protegido)";
function arquivos(dir: string, nome: string): string[] {
  return readdirSync(path.join(RAIZ, dir)).flatMap((n) => {
    const rel = `${dir}/${n}`;
    return statSync(path.join(RAIZ, rel)).isDirectory() ? arquivos(rel, nome) : n === nome ? [rel] : [];
  });
}
const fonte = (rel: string) => readFileSync(path.join(RAIZ, rel), "utf8");
const metodosDe = (rel: string) => [...fonte(rel).matchAll(/export (?:async function|const) (GET|POST|PUT|PATCH|DELETE)\b/g)].map((m) => m[1]);
/** As rotas de fora do portal que perguntam pela sessão do portal */
const deFora = () => [...arquivos("app/(publico)", "page.tsx"), ...arquivos("app/(publico)", "route.ts"), ...arquivos("app/api", "route.ts")]
  .filter((f) => !f.startsWith("app/api/portal/") && /getPortalSession|requirePortalSession/.test(fonte(f)));

/* ───────── Os casos ───────── */

interface Resposta { status: number; corpo: string }
interface Tentativa { params?: Record<string, string>; busca?: string; corpo?: unknown; form?: Record<string, string>; bytes?: Uint8Array }
interface CasoApi {
  /** O pedido com os ids de um lugar. `meu`: um lugar da pessoa, para misturar o id dela com o de fora */
  tentar: (l: Lugar, p: Pessoa, meu: Lugar) => Tentativa[];
  /** Com o lugar dela: o que a rota responde (uma lista vazia de tentativas de `proprio` = o mesmo `tentar`) */
  proprio?: (l: Lugar, p: Pessoa) => Promise<Tentativa> | Tentativa;
  ok: number | number[];
  /** Do cliente inteiro: o Usuário de local não abre nem o do próprio cliente */
  doCliente?: boolean;
  /** Só o Administrador do cliente (Pessoas) */
  soAdministrador?: boolean;
  /** Só os próprios métodos com "Enviar convite" mandam e-mail */
  mandaEmail?: boolean;
}

/** O mês de Brasília, como nas rotas: no último dia do mês, depois das 21 h, o de UTC já é o seguinte */
const mesAtual = () => chaveHojeBR().slice(0, 7);
let vez = 0;
const chamado = (l: Lugar, extra: object = {}) => ({ descricao: `Chamado de teste ${++vez}`, unidadeId: `un-${l}`, urgencia: "NORMAL", ...extra });
const arquivoPedido = { nome: "pc.pdf", tipo: "application/pdf", tamanho: 9, conteudo: PDF };

const API: Record<string, Record<string, CasoApi>> = {
  "chamados": { POST: {
    ok: 201,
    tentar: (l, _p, meu) => [{ corpo: chamado(l) }, { corpo: chamado(l, { equipamentoId: `eq-${l}` }) }, { corpo: chamado(meu, { equipamentoId: `eq-${l}` }) }, { corpo: chamado(l, { equipamentoId: `eq-${meu}` }) }, { corpo: { descricao: "Só o equipamento", equipamentoId: `eq-${l}` } }],
    proprio: (l) => ({ corpo: chamado(l, { equipamentoId: `eq-${l}` }) }),
  } },
  "chamados/[id]/cancelar": { POST: {
    ok: 200, tentar: (l) => [{ params: { id: `os-${l}` }, corpo: { motivo: "teste" } }, { params: { id: `meu-${l}` }, corpo: {} }],
    proprio: async (l, p) => {
      const id = `canc-${++vez}`;
      await prisma.ordemServico.create({ data: { id, numero: `OS-C${vez}`, empresaId: p.e, clienteId: p.c, criadoPorId: `u-${p.e}`, unidadeId: `un-${l}`, prioridade: "NORMAL", origem: "PORTAL_CLIENTE", status: "AGUARDANDO_ATENDIMENTO", contatoOrigemId: p.id, descricao: "Para cancelar" } });
      return { params: { id }, corpo: { motivo: "teste" } };
    },
  } },
  "chamados/[id]/comentarios": { POST: {
    ok: 201, tentar: (l) => [{ params: { id: `os-${l}` }, form: { texto: "Comentário de fora" } }],
    proprio: (l) => ({ params: { id: `os-${l}` }, form: { texto: `Comentário ${++vez}` } }),
  } },
  "chamados/[id]/comentarios/[comentarioId]": { PATCH: {
    ok: 200,
    tentar: (l, _p, meu) => [[`os-${l}`, `com-${l}`], [`os-${meu}`, `com-${l}`], [`os-${l}`, `com-${meu}`]].map(([id, comentarioId]) => ({ params: { id, comentarioId }, corpo: { texto: "Trocado de fora" } })),
    proprio: async (l, p) => {
      const comentarioId = `cp-${++vez}`;
      await prisma.osComentarioExterno.create({ data: { id: comentarioId, empresaId: p.e, ordemServicoId: `os-${l}`, autorNome: "Eu", texto: "Antes", doCliente: true, contatoClienteId: p.id } });
      return { params: { id: `os-${l}`, comentarioId }, corpo: { texto: "Depois" } };
    },
  } },
  "chamados/[id]/comentarios/anexos/[anexoId]": { GET: {
    ok: 200, tentar: (l, _p, meu) => [[`os-${l}`, `anx-${l}`], [`os-${meu}`, `anx-${l}`], [`os-${l}`, `anx-${meu}`]].map(([id, anexoId]) => ({ params: { id, anexoId } })),
    proprio: (l) => ({ params: { id: `os-${l}`, anexoId: `anx-${l}` } }),
  } },
  "chamados/[id]/fotos/[anexoId]": { GET: {
    ok: 200, tentar: (l, _p, meu) => [[`os-${l}`, `foto-${l}`], [`os-${meu}`, `foto-${l}`], [`os-${l}`, `foto-${meu}`]].map(([id, anexoId]) => ({ params: { id, anexoId } })),
    proprio: (l) => ({ params: { id: `os-${l}`, anexoId: `foto-${l}` } }),
  } },
  "chamados/[id]/video": {
    // Sem armazenamento no teste, o envio do próprio chamado para no 409; o de fora nem chega lá (404)
    POST: { ok: 409, tentar: (l) => [{ params: { id: `os-${l}` }, busca: "envio=abcdefghij0123456789&parte=0&partes=1", bytes: new Uint8Array([1, 2, 3]) }] },
    GET: {
      ok: 200, tentar: (l, _p, meu) => [[`os-${l}`, `vid-${l}`], [`os-${meu}`, `vid-${l}`], [`os-${l}`, `vid-${meu}`]].map(([id, v]) => ({ params: { id }, busca: `anexo=${v}` })),
      proprio: (l) => ({ params: { id: `os-${l}` }, busca: `anexo=vid-${l}` }),
    },
  },
  "equipamentos/[id]/foto": { GET: { ok: 200, tentar: (l) => [{ params: { id: `eq-${l}` }, busca: "i=0" }] } },
  "ocorrencias/[id]/foto": { GET: {
    ok: 200, tentar: (l, _p, meu) => [[`oc-${l}`, `ft-${l}`], [`oc-${meu}`, `ft-${l}`], [`oc-${l}`, `ft-${meu}`]].map(([id, f]) => ({ params: { id }, busca: `f=${f}` })),
    proprio: (l) => ({ params: { id: `oc-${l}` }, busca: `f=ft-${l}` }),
  } },
  "pmocs/[id]/art": { GET: { ok: 200, tentar: (l) => [{ params: { id: `pmoc-${l}` } }] } },
  "pmocs/[id]/documento": { GET: {
    ok: 200, tentar: (l, _p, meu) => [{ params: { id: `pmoc-${l}` } }, { params: { id: `pmoc-${l}` }, busca: `local=un-${meu}` }], proprio: (l) => ({ params: { id: `pmoc-${l}` } }),
  } },
  "pmocs/[id]/relatorio-mensal": { GET: {
    ok: 200, tentar: (l, _p, meu) => [{ params: { id: `pmoc-${l}` }, busca: `mes=${mesAtual()}` }, { params: { id: `pmoc-${l}` }, busca: `mes=${mesAtual()}&local=un-${meu}` }],
    proprio: (l) => ({ params: { id: `pmoc-${l}` }, busca: `mes=${mesAtual()}` }),
  } },
  "laudos/[id]/arquivo": { GET: { ok: 200, tentar: (l) => [{ params: { id: `laudo-${l}` } }] } },
  "contratos/[id]/relatorio-mensal": { GET: {
    ok: 200, tentar: (l, _p, meu) => [{ params: { id: `ctr-${l}` }, busca: `mes=${mesAtual()}` }, { params: { id: `ctr-${l}` }, busca: `mes=${mesAtual()}&local=un-${meu}` }],
    proprio: (l) => ({ params: { id: `ctr-${l}` }, busca: `mes=${mesAtual()}` }),
  } },
  "obras/[id]/documentos/[documentoId]": { GET: {
    ok: 200, tentar: (l, _p, meu) => [[`obra-${l}`, `doc-${l}`], [`obra-${meu}`, `doc-${l}`], [`obra-${l}`, `doc-${meu}`]].map(([id, documentoId]) => ({ params: { id, documentoId } })),
    proprio: (l) => ({ params: { id: `obra-${l}`, documentoId: `doc-${l}` } }),
  } },
  "obras/[id]/relatorio": { GET: { ok: 200, tentar: (l) => [{ params: { id: `obra-${l}` } }] } },
  "reclamacoes": { POST: {
    ok: 201,
    tentar: (l, _p, meu) => [{ unidadeId: `un-${l}` }, { equipamentoId: `eq-${l}` }, { unidadeId: `un-${meu}`, equipamentoId: `eq-${l}` }, { unidadeId: `un-${l}`, equipamentoId: `eq-${meu}` },
      { ordemServicoId: `feita-${l}` }, { unidadeId: `un-${meu}`, ordemServicoId: `feita-${l}` }, { equipamentoId: `eq-${meu}`, ordemServicoId: `feita-${l}` }].map((x) => ({ corpo: { descricao: "Reclamação de fora", ...x } })),
    proprio: (l) => ({ corpo: { descricao: `Reclamação ${++vez}`, unidadeId: `un-${l}`, equipamentoId: `eq-${l}`, ordemServicoId: `feita-${l}` } }),
  } },
  "boletos/[id]/pdf": { GET: { ok: 200, doCliente: true, tentar: (l) => [{ params: { id: `cr-${donoDe(l)}` } }] } },
  "notas-fiscais/[id]/arquivo": { GET: { ok: 200, doCliente: true, tentar: (l) => ["pdf", "xml"].map((t) => ({ params: { id: `nf-${donoDe(l)}` }, busca: `tipo=${t}` })), proprio: (l) => ({ params: { id: `nf-${donoDe(l)}` }, busca: "tipo=pdf" }) } },
  "pedidos-compra": { POST: {
    ok: 201, doCliente: true,
    tentar: (l, _p, meu) => [{ osIds: [`feita-${l}`] }, { orcamentoIds: [`aprov-${l}`] }, { osIds: [`feita-${meu}`, `feita-${l}`] }].map((x) => ({ corpo: { numero: "PC-FORA", data: "2026-12-01", anexo: arquivoPedido, ...x } })),
    proprio: async (l, p) => {
      const id = `pcos-${++vez}`;
      await prisma.ordemServico.create({ data: { id, numero: `OS-P${vez}`, empresaId: p.e, clienteId: p.c, criadoPorId: `u-${p.e}`, unidadeId: `un-${l}`, prioridade: "NORMAL", status: "CONCLUIDA", dataConclusao: new Date(), descricao: "Espera o pedido" } });
      return { corpo: { numero: `PC-${vez}`, data: "2026-12-01", anexo: arquivoPedido, osIds: [id] } };
    },
  } },
  "pedidos-compra/[id]": { DELETE: {
    ok: 200, doCliente: true, tentar: (l) => [{ params: { id: `pc-${donoDe(l)}` } }],
    proprio: async (_l, p) => {
      const id = `pcr-${++vez}`;
      await prisma.pedidoCliente.create({ data: { id, empresaId: p.e, clienteId: p.c, origem: "PORTAL", situacao: "CONFERIR", numero: `R-${vez}`, data: new Date("2026-12-01"), enviadoPorContatoId: p.id, osPropostas: [] } });
      return { params: { id } };
    },
  } },
  "pedidos-compra/[id]/anexo": { GET: { ok: 200, doCliente: true, tentar: (l) => [{ params: { id: `pc-${donoDe(l)}` } }] } },
  "pessoas": {
    GET: { ok: 200, soAdministrador: true, tentar: () => [] },
    POST: {
      ok: 201, soAdministrador: true, mandaEmail: true,
      tentar: (l) => [{ corpo: { nome: "De fora", email: `fora${++vez}@x.test`, locais: [`un-${l}`], localPadrao: `un-${l}` } }],
      proprio: (l) => ({ corpo: { nome: "Pessoa nova", email: `nova${++vez}@x.test`, locais: [`un-${l}`], localPadrao: `un-${l}` } }),
    },
  },
  "pessoas/[id]": {
    PATCH: {
      ok: 200, soAdministrador: true,
      tentar: (l, _p, meu) => [{ params: { id: `pes-${l}` }, corpo: { locais: [`un-${l}`] } }, { params: { id: `pes-${l}` }, corpo: { locais: [`un-${meu}`] } }, { params: { id: `pes-${meu}` }, corpo: { locais: [`un-${l}`] } }],
      proprio: (l) => ({ params: { id: `pes-${l}` }, corpo: { locais: [`un-${l}`], localPadrao: `un-${l}` } }),
    },
    DELETE: {
      ok: 200, soAdministrador: true, tentar: (l) => [{ params: { id: `pes-${l}` } }],
      proprio: async (l, p) => ({ params: { id: await pessoaNova(l, p) } }),
    },
  },
  "pessoas/[id]/convite": { POST: {
    ok: 200, soAdministrador: true, mandaEmail: true, tentar: (l) => [{ params: { id: `pes-${l}` } }],
    proprio: async (l, p) => ({ params: { id: await pessoaNova(l, p, true) } }),
  } },
};

/** A conta da própria pessoa: não recebe id. O id de outra no corpo não muda a outra */
const DA_PROPRIA_CONTA = ["avisos", "perfil", "senha"];
/** Sem sessão: a resposta não diz nada de ninguém */
const ENTRADA = ["definir-senha", "definir-senha/novo-convite", "esqueci-senha"];

async function pessoaNova(l: Lugar, p: Pessoa, convite = false) {
  const id = `pn-${++vez}`;
  await prisma.contatoCliente.create({ data: { id, empresaId: p.e, clienteId: p.c, nome: "Temporária", email: `${id}@x.test`, senha: "$2a$04$hash", permissoes: TODAS, papelPortal: "LOCAL", trocarSenha: convite } });
  await prisma.contatoClienteLocal.create({ data: { empresaId: p.e, contatoId: id, unidadeId: `un-${l}`, padrao: true } });
  return id;
}

/** As telas com id: a de fora não existe */
const TELAS_COM_ID: Record<string, (l: Lugar) => Record<string, string>> = {
  "chamados/[id]": (l) => ({ id: `os-${l}` }),
  "equipamentos/[id]": (l) => ({ id: `eq-${l}` }),
  "obras/[id]": (l) => ({ id: `obra-${l}` }),
};
/** As telas de lista: `mostra` = a marca do lugar aparece para quem é dele; `doCliente` = a do cliente inteiro */
const TELAS: Record<string, { mostra?: "lugar" | "cliente"; so?: "doCliente" | "administrador" }> = {
  "dashboard": { mostra: "lugar" }, "chamados": { mostra: "lugar" }, "chamados/novo": { mostra: "lugar" }, "agenda": { mostra: "lugar" }, "documentos": { mostra: "lugar" },
  "equipamentos": { mostra: "lugar" }, "obras": { mostra: "lugar" }, "locais": { mostra: "lugar" }, "reclamacao": {}, "orcamentos": { mostra: "lugar" },
  "financeiro": { mostra: "cliente", so: "doCliente" }, "pedidos-compra": { mostra: "cliente", so: "doCliente" }, "pessoas": { mostra: "lugar", so: "administrador" }, "perfil": {},
};
/** Sem dado de cliente: só redireciona, a entrada ou o aviso */
const TELAS_SEM_DADO = ["(protegido)/[...naoExiste]", "(protegido)/documentos/local/[id]", "definir-senha", "esqueci-senha", "indisponivel", "login", "", "trocar-senha"];

let prisma: any;

describe.skipIf(!URL_PG)("portal: isolamento por cliente, por local e por empresa em toda rota (PostgreSQL real)", () => {
  /** Entra pelo caminho real: papel, locais e permissões relidos do banco */
  async function entrar(p: Pessoa) {
    const { conferirTokenPortal } = await import("@/lib/sessao-portal");
    const t: any = await conferirTokenPortal({ id: p.id } as any, false);
    expect(t, `sessão de ${p.nome}`).toBeTruthy();
    est.portal = { user: {
      id: p.id, empresaId: p.e, clienteId: p.c, clienteNome: "Cliente", email: null, name: p.id,
      permissoes: t.permissoes, trocarSenha: false, papel: t.papel ?? null, locais: t.locais ?? [], localPadrao: t.localPadrao ?? null,
    } };
    return est.portal.user;
  }

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    // O retrato do banco: a contagem e o conteúdo de cada tabela, menos o contador de tentativas
    await prisma.$executeRawUnsafe(`
      CREATE FUNCTION "${SCHEMA}".retrato() RETURNS text LANGUAGE plpgsql AS $$
      DECLARE t record; h text; tudo text := '';
      BEGIN
        FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = '${SCHEMA}' AND tablename <> 'tentativas_acesso' ORDER BY 1 LOOP
          EXECUTE format('SELECT md5(string_agg(x::text, ''|'' ORDER BY x::text)) FROM "${SCHEMA}".%I x', t.tablename) INTO h;
          IF h IS NOT NULL THEN tudo := tudo || t.tablename || ':' || h || E'\\n'; END IF;
        END LOOP;
        RETURN tudo;
      END $$`);

    const d = (dias: number) => { const x = new Date(Date.now() + dias * 86_400_000); return new Date(`${x.toISOString().slice(0, 10)}T00:00:00Z`); };
    for (const [e, cnpj] of [["e1", "12.345.678/0001-90"], ["e2", "98.765.432/0001-10"]]) {
      await prisma.empresa.create({ data: { id: e, nome: `Empresa ${e} (fictícia)`, cnpj, email: `${e}@x.test` } });
      await prisma.usuario.create({ data: { id: `u-${e}`, empresaId: e, nome: "Gestor", email: `g-${e}@x.test`, senha: "x", role: "ADMIN" } });
    }
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Colégio (fictício)", cpfCnpj: "11222333000181", portalAtivo: true },
      { id: "c2", empresaId: "e1", nome: "Cliente MARCAVIZINHO", cpfCnpj: "11222333000262", portalAtivo: true },
      { id: "c3", empresaId: "e2", nome: "Cliente MARCAOUTRAEMPRESA", cpfCnpj: "11222333000343", portalAtivo: true },
    ].map((c) => ({ ...c, exigePcAntesNf: true, portalAutogestao: true, portalLocalAprovaOrcamento: true, portalLimiteAcessos: 90 })) });
    for (const l of LUGARES) await prisma.unidade.create({ data: { id: `un-${l}`, empresaId: ONDE[l].e, clienteId: ONDE[l].c, nome: `Unidade ${MARCA[l]}` } });
    for (const p of PESSOAS) await prisma.contatoCliente.create({ data: { id: p.id, empresaId: p.e, clienteId: p.c, nome: p.id, email: `${p.id}@x.test`, senha: "$2a$04$hash", permissoes: TODAS, papelPortal: p.papel } });
    await prisma.contatoClienteLocal.create({ data: { empresaId: "e1", contatoId: "p-rui", unidadeId: "un-S", padrao: true } });

    let n = 0;
    for (const l of LUGARES) {
      const { e, c, u } = ONDE[l], m = MARCA[l], base = { empresaId: e, clienteId: c, criadoPorId: `u-${e}`, unidadeId: u, prioridade: "NORMAL" as const };
      await prisma.contatoCliente.create({ data: { id: `pes-${l}`, empresaId: e, clienteId: c, nome: `Pessoa ${m}`, email: `pes-${l}@x.test`.toLowerCase(), senha: "$2a$04$hash", permissoes: TODAS, papelPortal: "LOCAL" } });
      await prisma.contatoClienteLocal.create({ data: { empresaId: e, contatoId: `pes-${l}`, unidadeId: u, padrao: true } });
      await prisma.equipamento.create({ data: { id: `eq-${l}`, empresaId: e, unidadeId: u, tipo: "AR_CONDICIONADO_SPLIT", nome: `Split ${m}`, marca: "Marca", modelo: "M", fotos: [PNG] } });
      await prisma.qrcode.create({ data: { empresaId: e, codigo: `EQ-${l}`, equipamentoId: `eq-${l}`, tokenPublico: `qr-${l}` } });
      await prisma.ordemServico.create({ data: { ...base, id: `os-${l}`, numero: `OS-${++n}`, origem: "PORTAL_CLIENTE", status: "AGUARDANDO_ATENDIMENTO", contatoOrigemId: `pes-${l}`, descricao: `Chamado ${m}`, equipamentoId: `eq-${l}` } });
      await prisma.ordemServico.create({ data: { ...base, id: `meu-${l}`, numero: `OS-${++n}`, origem: "PORTAL_CLIENTE", status: "AGUARDANDO_ATENDIMENTO", contatoOrigemId: `pes-${l}`, descricao: `Outro ${m}` } });
      await prisma.ordemServico.create({ data: { ...base, id: `feita-${l}`, numero: `OS-${++n}`, status: "CONCLUIDA", dataConclusao: new Date(), descricao: `Limpeza ${m}` } });
      await prisma.osAceite.create({ data: { empresaId: e, ordemServicoId: `feita-${l}`, token: `ace-${m}` } });
      await prisma.relatorioOs.create({ data: { empresaId: e, ordemServicoId: `feita-${l}`, numero: `REL-${m}`, mesReferencia: 12, anoReferencia: 2026, tokenPublico: `rel-${m}` } });
      await prisma.osAnexo.create({ data: { id: `foto-${l}`, ordemServicoId: `os-${l}`, nome: "f.png", tipo: "image/png", tamanho: 70, conteudo: PNG } });
      await prisma.osAnexo.create({ data: { id: `vid-${l}`, ordemServicoId: `os-${l}`, clientId: `portal-video:pes-${l}:os-${l}:abcdefghij0123456789`, nome: "v.mp4", tipo: "video/mp4", tamanho: 9, conteudo: "data:video/mp4;base64,AAAAIGZ0eXBpc29t" } });
      // Os comentários são de quem ataca também: nem assim o de outro lugar é corrigido (o chamado é de fora)
      await prisma.osComentarioExterno.create({ data: { id: `com-${l}`, empresaId: e, ordemServicoId: `os-${l}`, autorNome: "Alguém", texto: `Comentário ${m}`, doCliente: true, contatoClienteId: `pes-${l}`, anexos: { create: { id: `anx-${l}`, empresaId: e, nome: "a.pdf", tipo: "application/pdf", tamanho: 9, conteudo: PDF } } } });
      await prisma.pmoc.create({ data: { id: `pmoc-${l}`, empresaId: e, clienteId: c, unidadeId: u, nome: `PMOC ${m}`, dataInicio: d(-90), dataExpiracao: d(700), status: "PUBLICADO", artArquivo: PDF, artArquivoNome: "art.pdf" } });
      await prisma.laudoQualidadeAr.create({ data: { id: `laudo-${l}`, empresaId: e, unidadeId: u, dataColeta: d(-60), laboratorio: `Lab ${m}`, validade: d(15), resultado: "CONFORME", arquivoNome: "laudo.pdf", arquivoTipo: "application/pdf", arquivoTamanho: 10, conteudo: PDF } });
      await prisma.contrato.create({ data: { id: `ctr-${l}`, empresaId: e, clienteId: c, numero: `CT-${m}`, tipo: "MANUTENCAO_PREVENTIVA", dataInicio: d(-90), dataFim: d(20), unidades: { create: { unidadeId: u } } } });
      await prisma.projeto.create({ data: { id: `obra-${l}`, empresaId: e, numero: `OB-${l}`, titulo: `Obra ${m}`, clienteId: c, unidadeId: u, situacao: "EM_EXECUCAO", dataInicio: d(-30), dataFim: d(60) } });
      await prisma.projetoDocumento.create({ data: { id: `doc-${l}`, empresaId: e, projetoId: `obra-${l}`, tipo: "PROJETO", descricao: `Planta ${m}`, arquivoNome: "p.pdf", arquivoTipo: "application/pdf", arquivoTamanho: 9, enviadoPorNome: "Gestor", conteudo: PDF, visivelCliente: true } });
      const orc = { empresaId: e, clienteId: c, unidadeId: u, criadoPorId: `u-${e}` };
      await prisma.orcamento.create({ data: { ...orc, id: `orc-${l}`, codigo: `ORC-${l}1`, nome: `Orçamento ${m}`, status: "ENVIADO", tokenPublico: `orc-${m}` } });
      await prisma.orcamento.create({ data: { ...orc, id: `aprov-${l}`, codigo: `ORC-${l}2`, nome: `Aprovado ${m}`, status: "APROVADO", tokenPublico: `apr-${m}`, assinadoEm: new Date() } });
      // A visita marcada, com o equipamento e a foto do problema
      await prisma.atividadeOs.create({ data: { id: `at-${l}`, empresaId: e, ordemServicoId: `os-${l}`, titulo: `Visita ${m}`, dataAgendada: d(3) } });
      await prisma.atividadeEquipamento.create({ data: { atividadeId: `at-${l}`, equipamentoId: `eq-${l}` } });
      await prisma.fotoAtendimento.create({ data: { id: `ft-${l}`, empresaId: e, atividadeId: `at-${l}`, equipamentoId: `eq-${l}`, url: PNG } });
      await prisma.pmocOcorrencia.create({ data: { id: `oc-${l}`, empresaId: e, clienteId: c, unidadeId: u, equipamentoId: `eq-${l}`, atividadeId: `at-${l}`, data: new Date(), descricao: `Parado ${m}`, gravidade: "ALTA", tipo: "PARADO", etapa: "A_ORCAR", etapaEm: new Date() } });
    }
    // O contrato e o plano da rede do Colégio: cobrem a Sul e a Norte
    await prisma.contrato.create({ data: { id: "ctr-rede", empresaId: "e1", clienteId: "c1", numero: "CT-REDE", tipo: "MANUTENCAO_PREVENTIVA", dataInicio: d(-90), unidades: { create: [{ unidadeId: "un-S" }, { unidadeId: "un-N" }] } } });
    await prisma.pmoc.create({ data: { id: "pmoc-rede", empresaId: "e1", clienteId: "c1", unidadeId: "un-N", nome: "PMOC da rede", dataInicio: d(-90), dataExpiracao: d(700), status: "PUBLICADO", equipamentos: { create: [{ equipamentoId: "eq-S" }, { equipamentoId: "eq-N" }] } } });
    // Do cliente inteiro
    for (const t of ["T", "V", "E"] as Dono[]) {
      const { e, c } = ONDE[t === "T" ? "S" : t], m = MARCA[t];
      await prisma.medicao.create({ data: { id: `med-${t}`, empresaId: e, clienteId: c, numero: `MED-${m}`, mes: 11, ano: 2026, status: "AGUARDANDO_APROVACAO", tokenPublico: `med-${m}`, valorLiquido: 900 } });
      await prisma.contaReceber.create({ data: { id: `cr-${t}`, empresaId: e, clienteId: c, numero: `CR-${m}`, descricao: `Fatura ${m}`, valor: 900, status: "A_RECEBER", dataVencimento: d(10), boletoStatus: "EMITIDO", boletoId: `bol-${m}`, boletoBanco: "INTER" } });
      await prisma.notaFiscal.create({ data: { id: `nf-${t}`, empresaId: e, clienteId: c, origem: "MEDICAO", grupo: "g", ambiente: "PRODUCAO", status: "CONCLUIDO", numero: `NF${m}`, plugnotasId: `pn-${m}`, valorServicos: 10, autorizadaEm: new Date(), discriminacao: "x", tomadorCpfCnpj: "11222333000181", tomadorNome: "x" } });
      await prisma.pedidoCliente.create({ data: { id: `pc-${t}`, empresaId: e, clienteId: c, origem: "PORTAL", situacao: "CONFIRMADO", numero: `PC-${m}`, data: d(-5), anexo: PDF, anexoNome: "pc.pdf", anexoTipo: "application/pdf" } });
    }
  }, 300_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  const retrato = async (): Promise<string> => (await prisma.$queryRawUnsafe(`SELECT "${SCHEMA}".retrato() AS r`))[0].r;

  /** O texto da resposta: o do PDF é lido por dentro (o comprimido esconderia a marca) */
  async function textoDe(r: Response): Promise<string> {
    const b = new Uint8Array(await r.arrayBuffer()), cru = Buffer.from(b).toString("utf8");
    if (!cru.startsWith("%PDF") || b.length < 200) return cru;
    const { extractText, getDocumentProxy } = await import("unpdf");
    return (await extractText(await getDocumentProxy(b), { mergePages: true })).text;
  }
  async function chamar(rota: string, metodo: string, t: Tentativa): Promise<Resposta> {
    await prisma.tentativaAcesso.deleteMany({});
    const mod = await import(/* @vite-ignore */ `@/${rota.replace(/\.tsx?$/, "")}`);
    const corpo = t.form ? (() => { const f = new FormData(); for (const [k, v] of Object.entries(t.form!)) f.set(k, v); return f; })() : t.bytes ?? (t.corpo === undefined ? undefined : JSON.stringify(t.corpo));
    const req = new NextRequest(`http://localhost/x${t.busca ? `?${t.busca}` : ""}`, { method: metodo, body: corpo as any, headers: { "x-forwarded-for": "10.0.0.1", ...(t.corpo === undefined ? {} : { "Content-Type": "application/json" }) } });
    const r: Response = await mod[metodo](req, { params: Promise.resolve(t.params ?? {}) });
    return { status: r.status, corpo: await textoDe(r) };
  }
  const semMarca = (texto: string, marcas: string[], onde: string) => { for (const m of marcas) expect(texto.includes(m), `${onde}: apareceu ${m}`).toBe(false); };

  it("toda tela, API e método do portal, e toda rota de fora com a sessão do portal, tem caso neste arquivo", () => {
    const apis = arquivos("app/api/portal", "route.ts").map((f) => [f.slice("app/api/portal/".length, -"/route.ts".length), metodosDe(f)] as const);
    const cobertas = new Set([...Object.keys(API), ...DA_PROPRIA_CONTA, ...ENTRADA]);
    expect(apis.map(([r]) => r).sort()).toEqual([...cobertas].sort());
    for (const [r, metodos] of apis) if (API[r]) expect(Object.keys(API[r]).sort(), r).toEqual([...metodos].sort());
    const telas = arquivos("app/(portal)/portal", "page.tsx").map((f) => f.slice("app/(portal)/portal/".length, -"page.tsx".length).replace(/\/$/, ""));
    expect(telas.sort()).toEqual([...[...Object.keys(TELAS), ...Object.keys(TELAS_COM_ID)].map((t) => `(protegido)/${t}`), ...TELAS_SEM_DADO].sort());
    expect(deFora().sort()).toEqual([
      "app/(publico)/orcamento/[token]/page.tsx", "app/(publico)/qr/[token]/page.tsx", "app/(publico)/relatorio/aceite/[token]/page.tsx", "app/api/publico/aceites/[token]/confirmar/route.ts",
      "app/api/publico/orcamentos/[token]/aprovar/route.ts", "app/api/qr/[token]/chamado/route.ts",
    ]);
  });

  describe.each(Object.entries(API).flatMap(([rota, ms]) => Object.entries(ms).map(([metodo, caso]) => ({ rota, metodo, caso }))))("$metodo /api/portal/$rota", ({ rota, metodo, caso }) => {
    const arquivo = `app/api/portal/${rota}/route.ts`;
    const podeAqui = (p: Pessoa) => !(caso.doCliente && p.papel === "LOCAL") && !(caso.soAdministrador && p.papel !== "ADMINISTRADOR");

    it("sem sessão: 401 e nada gravado", async () => {
      est.portal = null; est.emails = [];
      const antes = await retrato();
      const [t] = [...caso.tentar("S", PESSOAS[0], "S"), {}];
      expect((await chamar(arquivo, metodo, t)).status).toBe(401);
      expect(await retrato()).toBe(antes);
      expect(est.emails).toEqual([]);
    });

    it.each(PESSOAS)("$nome: os ids de fora são recusados, sem dado, sem gravar e sem e-mail", async (p) => {
      await entrar(p);
      est.emails = []; est.banco = [];
      // Sem direito à rota, os ids do próprio cliente também são de fora
      const fora = podeAqui(p) ? alheios(p) : LUGARES;
      const antes = await retrato();
      for (const l of fora) for (const t of caso.tentar(l, p, p.meus[0])) {
        // Do cliente inteiro: S e N são o mesmo dono (para o Administrador, nenhum dos dois é de fora)
        const r = await chamar(arquivo, metodo, t), onde = `${p.nome} → ${l} ${JSON.stringify(t).slice(0, 160)}`;
        expect([400, 403, 404], `${onde} respondeu ${r.status}: ${r.corpo.slice(0, 200)}`).toContain(r.status);
        semMarca(r.corpo, Object.values(MARCA), onde);
      }
      expect(await retrato()).toBe(antes);
      expect(est.emails).toEqual([]);
      expect(est.banco).toEqual([]);
    });

    it.each(PESSOAS)("$nome: com os ids dela a rota responde, sem marca de fora", async (p) => {
      await entrar(p);
      for (const l of p.meus) {
        est.emails = [];
        const t = caso.proprio ? await caso.proprio(l, p) : caso.tentar(l, p, l)[0] ?? {};
        const r = await chamar(arquivo, metodo, t), onde = `${p.nome} → ${l}`;
        if (podeAqui(p)) expect([caso.ok].flat(), `${onde} respondeu ${r.status}: ${r.corpo.slice(0, 200)}`).toContain(r.status);
        else expect([403, 404], onde).toContain(r.status);
        semMarca(r.corpo, proibidas(p), onde);
        // Nenhum e-mail sai sozinho: só o convite que a pessoa pediu
        expect(est.emails.length, onde).toBe(caso.mandaEmail && podeAqui(p) ? 1 : 0);
      }
    });
  });

  it.each(DA_PROPRIA_CONTA)("PATCH /api/portal/%s: só a própria conta; o id de outra pessoa no corpo não muda a outra", async (rota) => {
    const corpo: any = { avisos: { grupo: "VISITA", receber: false }, perfil: { nome: "Trocado" }, senha: { senhaAtual: "x", novaSenha: "Nova@Senha123", confirmar: "Nova@Senha123" } }[rota];
    const outros = async (p: Pessoa) => JSON.stringify(await prisma.contatoCliente.findMany({ where: { id: { not: p.id } }, orderBy: { id: "asc" } }));
    for (const p of PESSOAS) {
      await entrar(p);
      est.emails = [];
      const antes = await outros(p);
      for (const l of LUGARES) for (const extra of [{}, { id: `pes-${l}` }, { contatoId: `pes-${l}`, clienteId: ONDE[l].c, empresaId: ONDE[l].e, email: `pes-${l}@x.test` }]) {
        const r = await chamar(`app/api/portal/${rota}/route.ts`, "PATCH", { corpo: { ...corpo, ...extra } });
        expect(r.status, `${rota}: ${r.corpo}`).toBeLessThan(500);
        semMarca(r.corpo, Object.values(MARCA), rota);
      }
      expect(await outros(p)).toBe(antes);
      expect(est.emails).toEqual([]);
    }
    est.portal = null;
    expect((await chamar(`app/api/portal/${rota}/route.ts`, "PATCH", { corpo })).status).toBe(401);
  });

  it("a entrada não diz nada de ninguém: o link inválido é 400 e o e-mail que existe tem a mesma resposta do que não existe", async () => {
    est.portal = null; est.emails = [];
    const antes = await retrato();
    for (const token of ["qualquer", "p-carlos", "pes-V"]) {
      expect((await chamar("app/api/portal/definir-senha/route.ts", "POST", { corpo: { token, senha: "Nova@Senha123" } })).status).toBe(400);
      expect((await chamar("app/api/portal/definir-senha/novo-convite/route.ts", "POST", { corpo: { token } })).status).toBe(400);
    }
    const existe = await chamar("app/api/portal/esqueci-senha/route.ts", "POST", { corpo: { email: "p-carlos@x.test" } });
    expect(await chamar("app/api/portal/esqueci-senha/route.ts", "POST", { corpo: { email: "ninguem@x.test" } })).toEqual(existe);
    expect(await retrato()).toBe(antes);
    expect(est.emails).toEqual([]);
  });

  it("contrato e plano que cobrem a Sul e a Norte: o PDF do Usuário de local só tem a Sul; o do Administrador, as duas", async () => {
    const abrir = (rota: string, id: string, busca = "") => chamar(`app/api/portal/${rota}/route.ts`, "GET", { params: { id }, busca });
    const mes = `mes=${mesAtual()}`;
    await entrar(PESSOAS[0]);
    for (const busca of [mes, `${mes}&local=un-N`]) expect((await abrir("contratos/[id]/relatorio-mensal", "ctr-rede", busca)).status).toBe(404);
    for (const r of [await abrir("contratos/[id]/relatorio-mensal", "ctr-rede", `${mes}&local=un-S`), await abrir("pmocs/[id]/documento", "pmoc-rede")]) {
      expect(r.status).toBe(200);
      expect(r.corpo).toContain(MARCA.S);
      semMarca(r.corpo, proibidas(PESSOAS[0]), "PDF da rede para o Rui");
    }
    for (const rota of ["pmocs/[id]/art", "pmocs/[id]/relatorio-mensal"]) expect((await abrir(rota, "pmoc-rede", mes)).status, rota).toBe(404);
    await entrar(PESSOAS[1]);
    const doc = await abrir("pmocs/[id]/documento", "pmoc-rede");
    expect(doc.corpo).toContain(MARCA.S);
    expect(doc.corpo).toContain(MARCA.N);
  });

  it("convidar ou trocar locais com um local de fora no meio: só o do cliente é gravado", async () => {
    for (const p of PESSOAS.filter((x) => x.papel === "ADMINISTRADOR")) {
      await entrar(p);
      const meu = `un-${p.meus[0]}`;
      for (const l of alheios(p)) {
        const email = `mistura${++vez}@x.test`;
        const r = await chamar("app/api/portal/pessoas/route.ts", "POST", { corpo: { nome: "Mistura", email, locais: [`un-${l}`, meu], localPadrao: `un-${l}` } });
        expect(r.status).toBe(201);
        semMarca(r.corpo, proibidas(p), `${p.nome} → ${l}`);
        const nova = await prisma.contatoCliente.findFirst({ where: { email }, select: { id: true, empresaId: true, clienteId: true } });
        expect(nova).toMatchObject({ empresaId: p.e, clienteId: p.c });
        await chamar("app/api/portal/pessoas/[id]/route.ts", "PATCH", { params: { id: nova.id }, corpo: { locais: [meu, `un-${l}`], localPadrao: `un-${l}` } });
        expect(await prisma.contatoClienteLocal.findMany({ where: { contatoId: nova.id }, select: { unidadeId: true, padrao: true } })).toEqual([{ unidadeId: meu, padrao: true }]);
      }
    }
  });

  /* ───────── Telas ───────── */

  const tela = async (rota: string, params: Record<string, string> = {}, busca: Record<string, string> = {}) => {
    const { default: P } = await import(/* @vite-ignore */ `@/app/(portal)/portal/(protegido)/${rota}/page`);
    return renderToStaticMarkup(await P({ params: Promise.resolve(params), searchParams: Promise.resolve(busca) }) as any);
  };

  it.each(Object.entries(TELAS_COM_ID).map(([rota, ids]) => ({ rota, ids })))("tela $rota: a de fora não existe; a própria abre só com o que é da pessoa", async ({ rota, ids }) => {
    for (const p of PESSOAS) {
      await entrar(p);
      for (const l of alheios(p)) await expect(tela(rota, ids(l)), `${p.nome} → ${l}`).rejects.toThrow("NEXT_NOT_FOUND");
      for (const l of p.meus) {
        const html = await tela(rota, ids(l));
        expect(html, `${p.nome} → ${l}`).toContain(MARCA[l]);
        semMarca(html, proibidas(p), `${rota}, ${p.nome}`);
      }
    }
  });

  it.each(Object.entries(TELAS).map(([rota, caso]) => ({ rota, ...caso })))("tela $rota: nada de fora, nem com o local ou o equipamento de fora no endereço", async ({ rota, mostra, so }) => {
    for (const p of PESSOAS) {
      await entrar(p);
      const abre = !(so === "doCliente" && p.papel === "LOCAL") && !(so === "administrador" && p.papel !== "ADMINISTRADOR");
      const buscas = [{}, ...alheios(p).flatMap((l) => [{ local: `un-${l}` }, { equipamento: `eq-${l}` }, { local: `un-${l}`, equipamento: `eq-${l}`, status: "todos" }, { chamado: `feita-${l}` }])];
      for (const busca of buscas as Record<string, string>[]) {
        const html = await tela(rota, {}, busca).catch((e: Error) => { if (/NEXT_(NOT_FOUND|REDIRECT)/.test(e.message)) return e.message; throw e; });
        const onde = `${rota} ${JSON.stringify(busca)}, ${p.nome}`;
        semMarca(html, proibidas(p), onde);
        if (!abre) semMarca(html, Object.values(MARCA), onde);
        else if (mostra && !Object.keys(busca).length) for (const m of mostra === "cliente" ? [MARCA[donoDe(p.meus[0])]] : p.meus.map((l) => MARCA[l])) expect(html.includes(m), `${onde}: faltou ${m}`).toBe(true);
      }
    }
  });

  it("o menu e o cabeçalho do portal: nada de fora", async () => {
    const { default: Layout } = await import("@/app/(portal)/portal/(protegido)/layout");
    for (const p of PESSOAS) {
      await entrar(p);
      semMarca(renderToStaticMarkup(await Layout({ children: null }) as any), proibidas(p), p.nome);
    }
  });

  it("as telas de entrada e de aviso não têm dado de cliente", async () => {
    est.portal = null;
    const textos: string[] = [];
    for (const rota of TELAS_SEM_DADO) {
      const { default: P } = await import(/* @vite-ignore */ `@/app/(portal)/portal/${rota ? `${rota}/` : ""}page`);
      const html = await (async () => renderToStaticMarkup(await P({ params: Promise.resolve({ id: "un-V", naoExiste: ["un-V"] }), searchParams: Promise.resolve({ token: "qualquer", id: "un-V" }) }) as any))().catch((e: Error) => { if (/NEXT_(NOT_FOUND|REDIRECT)/.test(e.message)) return e.message; throw e; });
      textos.push(html);
      semMarca(html, Object.values(MARCA), rota);
    }
    expect(textos).toHaveLength(TELAS_SEM_DADO.length);
  });

  /* ───────── Fora do portal, com a sessão do portal ───────── */

  it("QR do equipamento: quem é de fora vê o mesmo que quem não entrou, e o chamado não fica no nome dele", async () => {
    const { default: Qr } = await import("@/app/(publico)/qr/[token]/page");
    const { POST } = await import("@/app/api/qr/[token]/chamado/route");
    const pagina = async (l: Lugar) => renderToStaticMarkup(await Qr({ params: Promise.resolve({ token: `qr-${l}` }), searchParams: Promise.resolve({}) } as any) as any);
    for (const l of LUGARES) {
      est.portal = null;
      const anonimo = await pagina(l);
      for (const p of PESSOAS) {
        await entrar(p);
        if (!p.meus.includes(l)) expect(await pagina(l), `${p.nome} → ${l}`).toBe(anonimo);
        await prisma.tentativaAcesso.deleteMany({});
        const descricao = `Pelo QR ${l} ${p.id}`;
        const r = await POST(new NextRequest("http://localhost/x", { method: "POST", headers: { "Content-Type": "application/json", "x-forwarded-for": "10.0.0.2" }, body: JSON.stringify({ nome: "Quem leu", telefone: "11999990000", descricao }) }), { params: Promise.resolve({ token: `qr-${l}` }) });
        expect(r.status).toBe(201);
        const os = await prisma.ordemServico.findFirst({ where: { descricao: { contains: descricao } }, select: { empresaId: true, clienteId: true, unidadeId: true, contatoOrigemId: true } });
        expect(os, `${p.nome} → ${l}`).toEqual({ empresaId: ONDE[l].e, clienteId: ONDE[l].c, unidadeId: `un-${l}`, contatoOrigemId: p.meus.includes(l) ? p.id : null });
      }
    }
  });

  it("confirmar serviço e aprovar orçamento pelo link: a sessão de outro cliente não vira a autora nem empresta o nome", async () => {
    const { default: Aceite } = await import("@/app/(publico)/relatorio/aceite/[token]/page");
    const confirmar = await import("@/app/api/publico/aceites/[token]/confirmar/route");
    const aprovar = await import("@/app/api/publico/orcamentos/[token]/aprovar/route");
    const { contatoQueAprovou } = await import("@/lib/portal/orcamento-local-server");
    const { default: Orcamento } = await import("@/app/(publico)/orcamento/[token]/page");
    expect(aprovar.POST).toBeTypeOf("function");
    for (const p of PESSOAS) for (const l of LUGARES) {
      const user = await entrar(p), doCliente = p.c === ONDE[l].c;
      const html = renderToStaticMarkup(await Aceite({ params: Promise.resolve({ token: `ace-${MARCA[l]}` }) }) as any);
      if (!doCliente) expect(html.includes(p.id), `${p.nome} → ${l}`).toBe(false);
      // O orçamento pelo link: a volta ao portal só para quem é do cliente dele
      const orc = renderToStaticMarkup(await Orcamento({ params: Promise.resolve({ token: `orc-${MARCA[l]}` }) }) as any);
      expect(orc.includes("data-voltar-portal"), `orçamento, ${p.nome} → ${l}`).toBe(doCliente);
      expect(await contatoQueAprovou(user, { empresaId: ONDE[l].e, clienteId: ONDE[l].c })).toBe(doCliente ? p.id : null);
      await prisma.osAceite.update({ where: { ordemServicoId: `feita-${l}` }, data: { situacao: "PENDENTE", contatoId: null, confirmadoEm: null } });
      const r = await confirmar.POST(new NextRequest("http://localhost/x", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nome: "Quem confirmou" }) }), { params: Promise.resolve({ token: `ace-${MARCA[l]}` }) });
      expect(r.status, await r.clone().text()).toBe(200);
      expect((await prisma.osAceite.findUnique({ where: { ordemServicoId: `feita-${l}` } })).contatoId).toBe(doCliente ? p.id : null);
    }
  });
});
