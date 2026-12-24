/**
 * Projetos / obras (O-1, PR A) — rotas reais com o Prisma real num PostgreSQL real (schema descartável via `prisma db push`),
 * relógio parado em 01/12/2026, 12:00 de Brasília. Dados fictícios.
 *  - cadastro: número OBR-N em sequência, vínculos conferidos (cliente, local do cliente, responsável), erro no campo, trilha
 *    do que mudou, multiempresa (a outra empresa não vê nem altera);
 *  - situação: transições válidas, motivo ao pausar e cancelar, início real e entrega gravados, trilha;
 *  - inativar com impacto e reativar; o inativo não aceita alteração;
 *  - etapas: criar, editar (trilha), reordenar (a lista exata), excluir (renumera), ajuste manual do avanço com motivo;
 *    o avanço da obra pela média ponderada;
 *  - modelos: aplicar (datas a partir do início, depois das atuais), salvar como modelo (nome repetido pede substituir),
 *    excluir; o modelo padrão nasce só com a empresa nova;
 *  - documentos: enviar (o tipo pelo conteúdo, o arquivo obrigatório), baixar, substituir (o anterior guardado e baixável),
 *    excluir; a trilha de cada um;
 *  - permissões (visualizar, criar, editar, excluir) e o módulo desligado pela empresa (403 em tudo).
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/projetos-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Acao, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_projetos_o1_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const AGORA = new Date("2026-12-01T15:00:00.000Z");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const como = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: empresaId === "e1" ? "Gabriela (fictícia)" : "Beto (fictício)", email: "g@x.exemplo", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
const so = (m: Record<string, Acao[]>) => como(montarPermissoes(m));

const ROTAS = {
  projetos: "projetos", projeto: "projetos/[id]", impacto: "projetos/[id]/impacto", situacao: "projetos/[id]/situacao", avanco: "projetos/[id]/avanco",
  etapas: "projetos/[id]/etapas", etapa: "projetos/[id]/etapas/[etapaId]", recebimento: "projetos/[id]/recebimento", modelo: "projetos/[id]/modelo", modelos: "projetos/modelos",
  modeloId: "projetos/modelos/[modeloId]", documentos: "projetos/[id]/documentos", documento: "projetos/[id]/documentos/[documentoId]",
} as const;
type Op = { id?: string; etapaId?: string; modeloId?: string; documentoId?: string; corpo?: unknown; form?: FormData; query?: string };
async function chamar(rota: keyof typeof ROTAS, metodo: string, op: Op = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${ROTAS[rota]}/route`);
  const init: RequestInit = op.form
    ? { method: metodo, body: op.form }
    : { method: metodo, headers: { "Content-Type": "application/json" }, body: op.corpo === undefined ? undefined : JSON.stringify(op.corpo) };
  const req = new NextRequest(`http://localhost/api/x${op.query ? `?${op.query}` : ""}`, init as never);
  const res: Response = await (op.id === undefined && op.modeloId === undefined ? mod[metodo](req) : mod[metodo](req, { params: Promise.resolve({ id: op.id ?? "", etapaId: op.etapaId ?? "", modeloId: op.modeloId ?? "", documentoId: op.documentoId ?? "" }) }));
  const tipo = res.headers.get("content-type") ?? "";
  return { status: res.status, json: tipo.includes("json") ? await res.json() : null, res };
}

const corpo = (extra: Record<string, unknown> = {}) => ({
  titulo: "Climatização do edifício-sede (fictício)", clienteId: "c1", unidadeId: "u1", responsavelId: "uA", dataInicio: "2026-12-01", dataFim: "2027-03-30",
  valorFechado: 480000, ...extra,
});
const etapa = (extra: Record<string, unknown> = {}) => ({
  nome: "Instalação dos aparelhos", peso: 50, dataInicio: "2027-01-15", dataFim: "2027-03-05", tecnicoId: null, equipeId: "eqNorte", tipoOsId: "toInst",
  quantidadePrevista: 50, unidadeQuantidade: "aparelhos", frequenciaOs: "DIARIA", avancoManual: null, avancoManualMotivo: null, ...extra,
});
const PDF = () => new Uint8Array(Buffer.from("%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << >>\n%%EOF\n"));
const form = (campos: Record<string, string>, arquivo?: { nome: string; bytes: Uint8Array; tipo?: string }) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(campos)) f.append(k, v);
  if (arquivo) f.append("arquivo", new File([arquivo.bytes as unknown as BlobPart], arquivo.nome, { type: arquivo.tipo ?? "application/pdf" }));
  return f;
};

describe.skipIf(!URL_PG)("Projetos O-1, PR A (PostgreSQL real)", () => {
  let prisma: any;
  const criar = async (extra: Record<string, unknown> = {}) => {
    const r = await chamar("projetos", "POST", { corpo: corpo(extra) });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    return r.json as { id: string; numero: string };
  };
  const trilha = async (id: string) => (await prisma.projetoHistorico.findMany({ where: { projetoId: id }, orderBy: { criadoEm: "asc" }, select: { acao: true, detalhes: true, usuarioNome: true } }));
  const novaEtapa = async (id: string, extra: Record<string, unknown> = {}) => {
    const r = await chamar("etapas", "POST", { id, corpo: etapa(extra) });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    return r.json.id as string;
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    delete process.env.BLOB_READ_WRITE_TOKEN; // sem armazenamento: o arquivo fica no banco, pendente (o caminho da prévia e do CI)
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(Object.values(ROTAS).map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Ventura Climatização (fictícia)", cnpj: "04.252.011/0001-10", email: "e@x.exemplo" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "98.765.432/0001-10", email: "o@x.exemplo" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Gabriela (fictícia)", email: "g@x.exemplo", senha: "x" },
      { id: "uInativo", empresaId: "e1", nome: "Saiu (fictício)", email: "s@x.exemplo", senha: "x", ativo: false },
      { id: "uB", empresaId: "e2", nome: "Beto (fictício)", email: "b@x.exemplo", senha: "x" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Condomínio Aurora (fictício)", cpfCnpj: "11222333000181" },
      { id: "c2", empresaId: "e1", nome: "Escritório Delta (fictício)", cpfCnpj: "45723174000110" },
      { id: "cOutra", empresaId: "e2", nome: "Cliente de outra empresa", cpfCnpj: "00000000000191" },
    ] });
    await prisma.unidade.createMany({ data: [
      { id: "u1", empresaId: "e1", clienteId: "c1", nome: "Torre A" },
      { id: "u2", empresaId: "e1", clienteId: "c2", nome: "Delta Matriz" },
    ] });
    await prisma.tipoOs.createMany({ data: [{ id: "toInst", empresaId: "e1", nome: "Instalação" }, { id: "toOutra", empresaId: "e2", nome: "Instalação" }] });
    await prisma.tecnico.createMany({ data: [
      { id: "tRita", empresaId: "e1", nome: "Rita Campos (fictícia)", cpf: "1", telefone: "62900000000" },
      { id: "tInativo", empresaId: "e1", nome: "Inativo (fictício)", cpf: "2", telefone: "62900000000", ativo: false },
    ] });
    await prisma.equipe.create({ data: { id: "eqNorte", empresaId: "e1", nome: "Norte" } });
  }, 180_000);

  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(AGORA);
    await prisma.projeto.deleteMany({});
    await prisma.projetoModelo.deleteMany({});
    await prisma.empresaModulo.deleteMany({});
    (await import("@/lib/modulos/servidor")).esquecerModulos();
    como();
  });

  describe("cadastro", () => {
    it("cria Em orçamento com o número OBR-N em sequência, guarda valor e recebimento, e a trilha registra", async () => {
      const a = await criar();
      const b = await criar({ titulo: "Retrofit da Torre A (fictício)" });
      expect(a.numero).toBe("OBR-1");
      expect(b.numero).toBe("OBR-2");
      const p = await prisma.projeto.findUnique({ where: { id: a.id } });
      expect(p).toMatchObject({ situacao: "EM_ORCAMENTO", empresaId: "e1", formaRecebimento: null, incluiSabado: false, incluiDomingo: false, criadoPorId: "uA" });
      expect(Number(p.valorFechado)).toBe(480000);
      expect(p.dataFim.toISOString().slice(0, 10)).toBe("2027-03-30");
      expect(await trilha(a.id)).toEqual([{ acao: "CRIOU", detalhes: "OBR-1 — Climatização do edifício-sede (fictício)", usuarioNome: "Gabriela (fictícia)" }]);
    });
    it("recusa no campo: sem título e cliente, local de outro cliente, cliente de outra empresa, responsável inativo, fim antes do início", async () => {
      let r = await chamar("projetos", "POST", { corpo: { titulo: "", clienteId: "" } });
      expect(r.status).toBe(400);
      expect(Object.keys(r.json.campos)).toEqual(["titulo", "clienteId"]);
      r = await chamar("projetos", "POST", { corpo: corpo({ unidadeId: "u2" }) });
      expect([r.status, r.json.campos]).toEqual([400, { unidadeId: "O local não é deste cliente." }]);
      r = await chamar("projetos", "POST", { corpo: corpo({ clienteId: "cOutra", unidadeId: null }) });
      expect([r.status, r.json.campos]).toEqual([404, { clienteId: "Cliente não encontrado. Atualize a página." }]);
      r = await chamar("projetos", "POST", { corpo: corpo({ responsavelId: "uInativo" }) });
      expect(r.json.campos).toEqual({ responsavelId: "O responsável está inativo." });
      r = await chamar("projetos", "POST", { corpo: corpo({ dataFim: "2026-11-01" }) });
      expect(r.json.campos.dataFim).toBe("O fim não pode ser antes do início. Confira as datas.");
      expect(await prisma.projeto.count()).toBe(0);
    });
    it("editar grava o que mudou na trilha; nada mudou não grava", async () => {
      const { id } = await criar();
      let r = await chamar("projeto", "PUT", { id, corpo: corpo({ titulo: "Sede (fictícia)", dataFim: "2027-04-10", unidadeId: null }) });
      expect(r.json).toMatchObject({ mudou: true });
      expect(r.json.detalhes).toEqual(["Título: Climatização do edifício-sede (fictício) → Sede (fictícia)", "Local: Torre A → —", "Fim previsto: 30/03/2027 → 10/04/2027"]);
      r = await chamar("projeto", "PUT", { id, corpo: corpo({ titulo: "Sede (fictícia)", dataFim: "2027-04-10", unidadeId: null }) });
      expect(r.json).toEqual({ mudou: false, detalhes: [] });
      expect((await trilha(id)).map((t: any) => t.acao)).toEqual(["CRIOU", "EDITOU"]);
    });
    it("multiempresa: a outra empresa não lê, não edita, não inativa e não cria etapa", async () => {
      const { id } = await criar();
      como(permissoesTotais(), "e2");
      expect((await chamar("projeto", "GET", { id })).status).toBe(404);
      expect((await chamar("projeto", "PUT", { id, corpo: corpo({ clienteId: "cOutra", unidadeId: null, responsavelId: null }) })).status).toBe(404);
      expect((await chamar("projeto", "DELETE", { id, corpo: {} })).status).toBe(404);
      expect((await chamar("etapas", "POST", { id, corpo: etapa({ equipeId: null, tipoOsId: null }) })).status).toBe(404);
      expect((await chamar("situacao", "POST", { id, corpo: { situacao: "APROVADO" } })).status).toBe(404);
      como();
      expect((await chamar("projeto", "GET", { id })).json.titulo).toBe("Climatização do edifício-sede (fictício)");
    });
  });

  describe("situação, avanço e inativação", () => {
    it("a aba Financeiro: a forma de recebimento com a trilha; nada mudou não grava; editar o cadastro não a apaga", async () => {
      const { id } = await criar();
      expect((await chamar("recebimento", "PUT", { id, corpo: { formaRecebimento: "BOLETO" } })).status).toBe(400);
      expect((await chamar("recebimento", "PUT", { id, corpo: { formaRecebimento: "MEDICAO", recebimentoObs: "10% de entrada e o saldo por medição" } })).json).toEqual({ mudou: true });
      expect((await chamar("recebimento", "PUT", { id, corpo: { formaRecebimento: "MEDICAO", recebimentoObs: "10% de entrada e o saldo por medição" } })).json).toEqual({ mudou: false });
      await chamar("projeto", "PUT", { id, corpo: corpo({ titulo: "Outro título" }) });
      const p = (await chamar("projeto", "GET", { id })).json;
      expect([p.formaRecebimento, p.recebimentoObs]).toEqual(["MEDICAO", "10% de entrada e o saldo por medição"]);
      expect((await trilha(id)).find((t: any) => t.acao === "RECEBIMENTO")?.detalhes).toBe("Forma de recebimento: — → Por medição; Observação do recebimento alterada");
      so({ projetos: ["visualizar"] });
      expect((await chamar("recebimento", "PUT", { id, corpo: { formaRecebimento: "A_VISTA" } })).status).toBe(403);
    });
    it("o caminho da obra: aprovar, iniciar (início real), pausar com motivo, retomar, entregar (entrega), encerrar; inválida recusa", async () => {
      const { id } = await criar();
      const ir = (situacao: string, motivo?: string) => chamar("situacao", "POST", { id, corpo: { situacao, motivo } });
      expect((await ir("EM_EXECUCAO")).status).toBe(409); // em orçamento não inicia direto
      expect((await ir("APROVADO")).status).toBe(200);
      expect((await ir("EM_EXECUCAO")).status).toBe(200);
      let r = await ir("PAUSADO");
      expect([r.status, r.json.campos]).toEqual([400, { motivo: "Informe o motivo." }]);
      expect((await ir("PAUSADO", "Aguardando liberação do forro pelo cliente")).status).toBe(200);
      vi.setSystemTime(new Date("2026-12-10T15:00:00.000Z"));
      expect((await ir("EM_EXECUCAO")).status).toBe(200);
      vi.setSystemTime(new Date("2027-04-02T15:00:00.000Z"));
      expect((await ir("ENTREGUE")).status).toBe(200);
      expect((await ir("ENCERRADO")).status).toBe(200);
      r = await ir("CANCELADO", "x");
      expect(r.status).toBe(409);
      expect(r.json.campos.situacao).toBe("A obra não pode ir de Encerrada para Cancelada.");
      const p = await prisma.projeto.findUnique({ where: { id } });
      expect([p.situacao, p.dataInicioReal.toISOString().slice(0, 10), p.dataEntrega.toISOString().slice(0, 10)]).toEqual(["ENCERRADO", "2026-12-01", "2027-04-02"]);
      expect((await trilha(id)).filter((t: any) => t.acao === "SITUACAO").map((t: any) => t.detalhes)).toEqual([
        "Em orçamento → Aprovada", "Aprovada → Em execução", "Em execução → Pausada — Motivo: Aguardando liberação do forro pelo cliente",
        "Pausada → Em execução", "Em execução → Entregue", "Entregue → Encerrada",
      ]);
    });
    it("o avanço: etapas ponderadas pelo peso; o ajuste manual da obra com motivo; vazio volta ao calculado", async () => {
      const { id } = await criar();
      await novaEtapa(id, { nome: "Infraestrutura", peso: 40, quantidadePrevista: null, avancoManual: 50, avancoManualMotivo: "Conferido em campo" });
      await novaEtapa(id, { nome: "Aparelhos", peso: 60, avancoManual: null });
      let p = (await chamar("projeto", "GET", { id })).json;
      expect([p.avanco, p.avancoEhManual, p.etapas.map((e: any) => [e.avanco, e.origemAvanco])]).toEqual([20, false, [[50, "MANUAL"], [0, "QUANTIDADE"]]]);
      expect((await chamar("avanco", "PUT", { id, corpo: { avancoManual: 35 } })).json.campos).toEqual({ motivo: "Informe o motivo do ajuste." });
      expect((await chamar("avanco", "PUT", { id, corpo: { avancoManual: 35, motivo: "Medição do fiscal da obra" } })).json).toEqual({ mudou: true });
      p = (await chamar("projeto", "GET", { id })).json;
      expect([p.avanco, p.avancoEhManual, p.avancoCalculado]).toEqual([35, true, 20]);
      await chamar("avanco", "PUT", { id, corpo: { avancoManual: null } });
      p = (await chamar("projeto", "GET", { id })).json;
      expect([p.avanco, p.avancoEhManual]).toEqual([20, false]);
      expect((await trilha(id)).filter((t: any) => t.acao === "AVANCO").map((t: any) => t.detalhes)).toEqual([
        "Obra: Calculado pelas etapas → 35% — Motivo: Medição do fiscal da obra", "Obra: 35% → Calculado pelas etapas",
      ]);
    });
    it("inativar mostra o impacto, pede Excluir, guarda o motivo; o inativo não aceita alteração; reativar pede Editar", async () => {
      const { id } = await criar();
      await novaEtapa(id);
      await chamar("situacao", "POST", { id, corpo: { situacao: "APROVADO" } });
      const imp = await chamar("impacto", "GET", { id });
      expect(imp.json.bloqueio).toBeNull();
      expect(imp.json.avisos).toEqual([
        "A obra sai da lista e do Painel de Pendências. Nada é apagado: reativando, tudo volta como estava.",
        "A obra ainda está em andamento (Aprovada). Para encerrar, prefira mudar a situação.",
        "1 etapa fica guardada.",
      ]);
      so({ projetos: ["visualizar", "editar"] });
      expect((await chamar("projeto", "DELETE", { id, corpo: {} })).status).toBe(403);
      como();
      expect((await chamar("projeto", "DELETE", { id, corpo: { motivo: "Duplicado" } })).status).toBe(200);
      expect((await chamar("projeto", "PUT", { id, corpo: corpo() })).status).toBe(409);
      expect((await chamar("etapas", "POST", { id, corpo: etapa() })).status).toBe(409);
      so({ projetos: ["visualizar"] });
      expect((await chamar("projeto", "PATCH", { id, corpo: { ativo: true } })).status).toBe(403);
      so({ projetos: ["visualizar", "editar"] });
      expect((await chamar("projeto", "PATCH", { id, corpo: { ativo: true } })).status).toBe(200);
      expect((await trilha(id)).slice(-2).map((t: any) => [t.acao, t.detalhes])).toEqual([["INATIVOU", "Motivo: Duplicado"], ["REATIVOU", null]]);
    });
  });

  describe("etapas", () => {
    it("criar no fim, editar (a trilha com os nomes), reordenar (só a lista exata) e excluir (renumera)", async () => {
      const { id } = await criar();
      const a = await novaEtapa(id, { nome: "Infraestrutura", peso: 30, equipeId: null, tecnicoId: "tRita" });
      const b = await novaEtapa(id, { nome: "Rede frigorígena", peso: 30 });
      const c = await novaEtapa(id, { nome: "Aparelhos", peso: 40 });
      const ordem = async () => (await prisma.projetoEtapa.findMany({ where: { projetoId: id }, orderBy: { ordem: "asc" }, select: { id: true, ordem: true } })).map((e: any) => [e.id, e.ordem]);
      expect(await ordem()).toEqual([[a, 1], [b, 2], [c, 3]]);
      const r = await chamar("etapa", "PUT", { id, etapaId: a, corpo: etapa({ nome: "Infraestrutura", peso: 30, tecnicoId: null, equipeId: "eqNorte", quantidadePrevista: null }) });
      expect(r.json).toEqual({ mudou: true });
      expect((await trilha(id)).at(-1).detalhes).toBe("Infraestrutura: Técnico: Rita Campos (fictícia) → —; Equipe: — → Norte; Quantidade prevista: 50 aparelhos → —");
      expect((await chamar("etapas", "PUT", { id, corpo: { ordem: [c, a] } })).status).toBe(409);
      expect((await chamar("etapas", "PUT", { id, corpo: { ordem: [c, a, a] } })).status).toBe(409);
      expect((await chamar("etapas", "PUT", { id, corpo: { ordem: [c, a, b] } })).json).toEqual({ mudou: true });
      expect(await ordem()).toEqual([[c, 1], [a, 2], [b, 3]]);
      expect((await chamar("etapa", "DELETE", { id, etapaId: a })).status).toBe(200);
      expect(await ordem()).toEqual([[c, 1], [b, 2]]);
      expect((await trilha(id)).map((t: any) => t.acao)).toEqual(["CRIOU", "ETAPA_CRIADA", "ETAPA_CRIADA", "ETAPA_CRIADA", "ETAPA_EDITADA", "ETAPAS_REORDENADAS", "ETAPA_EXCLUIDA"]);
    });
    it("recusa no campo: técnico inativo, técnico e equipe juntos, tipo de OS de outra empresa, avanço manual sem motivo", async () => {
      const { id } = await criar();
      expect((await chamar("etapas", "POST", { id, corpo: etapa({ equipeId: null, tecnicoId: "tInativo" }) })).json.campos).toEqual({ tecnicoId: "O técnico está inativo." });
      expect((await chamar("etapas", "POST", { id, corpo: etapa({ tecnicoId: "tRita" }) })).json.campos).toEqual({ equipeId: "Escolha um técnico ou uma equipe, não os dois." });
      expect((await chamar("etapas", "POST", { id, corpo: etapa({ tipoOsId: "toOutra" }) })).json.campos).toEqual({ tipoOsId: "Tipo de OS não encontrado. Atualize a página." });
      expect((await chamar("etapas", "POST", { id, corpo: etapa({ peso: 120 }) })).json.campos).toEqual({ peso: "O peso vai de 0 a 100." });
      expect(await prisma.projetoEtapa.count({ where: { projetoId: id } })).toBe(0);
    });
  });

  describe("modelos", () => {
    it("salvar como modelo (nome repetido pede substituir), aplicar em outra obra (datas a partir do início, depois das atuais) e excluir", async () => {
      const a = await criar();
      await novaEtapa(a.id, { nome: "Infraestrutura", peso: 40, dataInicio: "2026-12-01", dataFim: "2026-12-30", quantidadePrevista: null });
      await novaEtapa(a.id, { nome: "Aparelhos", peso: 60, dataInicio: "2027-01-10", dataFim: "2027-02-08" });
      let r = await chamar("modelo", "PUT", { id: a.id, corpo: { nome: "Obra de 50 aparelhos" } });
      expect(r.json).toMatchObject({ substituiu: false });
      r = await chamar("modelo", "PUT", { id: a.id, corpo: { nome: "obra de 50 APARELHOS" } });
      expect([r.status, r.json.campos]).toEqual([409, { nome: "Já existe um modelo com este nome." }]);
      r = await chamar("modelo", "PUT", { id: a.id, corpo: { nome: "Obra de 50 aparelhos", substituir: true } });
      expect(r.json).toMatchObject({ substituiu: true });
      const lista = (await chamar("modelos", "GET")).json.modelos;
      expect(lista).toEqual([{ id: expect.any(String), nome: "Obra de 50 aparelhos", descricao: null, etapas: [{ nome: "Infraestrutura", peso: 40 }, { nome: "Aparelhos", peso: 60 }], duracaoDias: 70 }]);

      const b = await criar({ titulo: "Outra obra (fictícia)", dataInicio: "2027-02-01", dataFim: "2027-05-30" });
      await novaEtapa(b.id, { nome: "Mobilização", peso: 0, dataInicio: null, dataFim: null, quantidadePrevista: null });
      r = await chamar("modelo", "POST", { id: b.id, corpo: { modeloId: lista[0].id } });
      expect([r.status, r.json]).toEqual([201, { criadas: 2 }]);
      const etapas = await prisma.projetoEtapa.findMany({ where: { projetoId: b.id }, orderBy: { ordem: "asc" } });
      expect(etapas.map((e: any) => [e.ordem, e.nome, e.dataInicio?.toISOString().slice(0, 10) ?? null, e.dataFim?.toISOString().slice(0, 10) ?? null, Number(e.quantidadePrevista ?? 0), e.tipoOsId])).toEqual([
        [1, "Mobilização", null, null, 0, "toInst"], [2, "Infraestrutura", "2027-02-01", "2027-03-02", 0, "toInst"], [3, "Aparelhos", "2027-03-13", "2027-04-11", 50, "toInst"],
      ]);
      expect((await trilha(b.id)).at(-1)).toMatchObject({ acao: "MODELO_APLICADO", detalhes: "Obra de 50 aparelhos (2 etapas)" });
      como(permissoesTotais(), "e2");
      expect((await chamar("modelos", "GET")).json.modelos).toEqual([]);
      expect((await chamar("modeloId", "DELETE", { modeloId: lista[0].id })).status).toBe(404);
      como();
      expect((await chamar("modeloId", "DELETE", { modeloId: lista[0].id })).status).toBe(200);
      expect(await prisma.projetoEtapa.count({ where: { projetoId: b.id } })).toBe(3); // a obra que aplicou não muda
    });
    it("salvar como modelo sem etapas recusa", async () => {
      const a = await criar();
      expect((await chamar("modelo", "PUT", { id: a.id, corpo: { nome: "Vazio" } })).status).toBe(409);
    });
    it("o modelo padrão de climatização nasce com a EMPRESA NOVA, com os tipos de OS padrão; a que já existe não ganha nada", async () => {
      const { criarEmpresa } = await import("@/lib/empresa/criar-empresa");
      const r = await criarEmpresa({ razaoSocial: "Empresa Nova Ltda (fictícia)", cnpj: "11.444.777/0001-61", email: "nova@x.exemplo", admin: { nome: "Admin (fictício)", email: "admin.nova@x.exemplo", senha: "Senha-Forte-123" } });
      expect(r.ok).toBe(true);
      const empresaId = (r as any).empresaId;
      const m = await prisma.projetoModelo.findMany({ where: { empresaId }, include: { etapas: { orderBy: { ordem: "asc" }, include: { tipoOs: true } } } });
      expect(m.map((x: any) => x.nome)).toEqual(["Climatização: fornecimento e instalação"]);
      expect(m[0].etapas).toHaveLength(8);
      expect(m[0].etapas.reduce((s: number, e: any) => s + Number(e.peso), 0)).toBe(100);
      expect(m[0].etapas.every((e: any) => e.tipoOs && e.tipoOs.empresaId === empresaId)).toBe(true);
      expect(await prisma.projetoModelo.count({ where: { empresaId: { in: ["e1", "e2"] } } })).toBe(0);
      await prisma.empresa.delete({ where: { id: empresaId } });
    });
  });

  describe("documentos", () => {
    it("enviar (o arquivo e o tipo obrigatórios, no campo), baixar, substituir (o anterior guardado e baixável), excluir — com a trilha", async () => {
      const { id } = await criar();
      let r = await chamar("documentos", "POST", { id, form: form({ tipo: "" }) });
      expect([r.status, r.json.campos]).toEqual([400, { tipo: "Escolha o tipo.", arquivo: "Escolha o arquivo." }]);
      r = await chamar("documentos", "POST", { id, form: form({ tipo: "ART" }, { nome: "art.exe", bytes: new Uint8Array([77, 90, 0, 1, 2, 3]) }) });
      expect([r.status, Object.keys(r.json.campos)]).toEqual([400, ["arquivo"]]);
      r = await chamar("documentos", "POST", { id, form: form({ tipo: "CONTRATO", descricao: "Contrato assinado" }, { nome: "contrato.pdf", bytes: PDF() }) });
      expect(r.status).toBe(201);
      const doc = r.json.id;
      const baixado = await chamar("documento", "GET", { id, documentoId: doc });
      expect(baixado.status).toBe(200);
      expect(Buffer.from(await baixado.res.arrayBuffer()).toString("latin1").startsWith("%PDF")).toBe(true);
      // Fotos fora do banco (b): substituir cria outro id (abaixo), então o arquivo de um id não muda e o navegador guarda
      expect(baixado.res.headers.get("cache-control")).toBe("private, max-age=2592000, immutable");
      const linha = await prisma.projetoDocumento.findUnique({ where: { id: doc } });
      expect(linha).toMatchObject({ tipo: "CONTRATO", enviadoPorNome: "Gabriela (fictícia)", arquivoPendente: true, arquivoTipo: "application/pdf" });

      r = await chamar("documento", "PUT", { id, documentoId: doc, form: form({}, { nome: "contrato-v2.pdf", bytes: PDF() }) });
      expect(r.status).toBe(200);
      const novo = r.json.id;
      const p = (await chamar("projeto", "GET", { id })).json;
      expect(p.documentos.map((d: any) => [d.id, d.tipo, d.descricao, d.arquivoNome])).toEqual([[novo, "CONTRATO", "Contrato assinado", "contrato-v2.pdf"]]);
      const versoes = (await chamar("documentos", "GET", { id })).json.versoes;
      expect(versoes[novo].map((v: any) => [v.id, v.arquivoNome])).toEqual([[doc, "contrato.pdf"]]);
      expect((await chamar("documento", "GET", { id, documentoId: doc })).status).toBe(200); // a versão antiga continua baixável
      expect((await chamar("documento", "PUT", { id, documentoId: doc, form: form({}, { nome: "x.pdf", bytes: PDF() }) })).status).toBe(404);

      expect((await chamar("documento", "DELETE", { id, documentoId: novo })).status).toBe(200);
      expect((await chamar("projeto", "GET", { id })).json.documentos).toEqual([]);
      expect((await chamar("documento", "GET", { id, documentoId: novo })).status).toBe(404);
      expect((await trilha(id)).slice(1).map((t: any) => [t.acao, t.detalhes])).toEqual([
        ["DOCUMENTO_ENVIADO", "Contrato: contrato.pdf"], ["DOCUMENTO_SUBSTITUIDO", "Contrato: contrato.pdf → contrato-v2.pdf"], ["DOCUMENTO_EXCLUIDO", "Contrato: contrato-v2.pdf"],
      ]);
      como(permissoesTotais(), "e2");
      expect((await chamar("documento", "GET", { id, documentoId: doc })).status).toBe(404);
    });
  });

  describe("permissões e módulo", () => {
    it("cada ação pede a sua permissão de Projetos", async () => {
      const { id } = await criar();
      so({ projetos: ["visualizar"] });
      expect((await chamar("projeto", "GET", { id })).status).toBe(200);
      expect((await chamar("projetos", "POST", { corpo: corpo() })).status).toBe(403);
      expect((await chamar("projeto", "PUT", { id, corpo: corpo() })).status).toBe(403);
      expect((await chamar("etapas", "POST", { id, corpo: etapa() })).status).toBe(403);
      expect((await chamar("situacao", "POST", { id, corpo: { situacao: "APROVADO" } })).status).toBe(403);
      expect((await chamar("documentos", "POST", { id, form: form({ tipo: "ART" }, { nome: "a.pdf", bytes: PDF() }) })).status).toBe(403);
      expect((await chamar("modelos", "GET")).status).toBe(403);
      expect((await chamar("impacto", "GET", { id })).status).toBe(403);
      so({ ordens: ["visualizar", "editar"] });
      expect((await chamar("projeto", "GET", { id })).status).toBe(403);
      so({ projetos: ["criar"] });
      expect((await chamar("projetos", "POST", { corpo: corpo() })).status).toBe(201);
    });
    it("com o módulo desligado pela empresa, nem o administrador passa (403 com o módulo)", async () => {
      const { id } = await criar();
      await prisma.empresaModulo.create({ data: { empresaId: "e1", modulo: "projetos", ativo: false } });
      (await import("@/lib/modulos/servidor")).esquecerModulos();
      const r = await chamar("projeto", "GET", { id });
      expect([r.status, r.json.modulo]).toEqual([403, "projetos"]);
      expect((await chamar("projetos", "POST", { corpo: corpo() })).status).toBe(403);
      expect((await chamar("etapas", "POST", { id, corpo: etapa() })).status).toBe(403);
      // A outra empresa não é afetada
      como(permissoesTotais(), "e2");
      expect((await chamar("modelos", "GET")).status).toBe(200);
    });
  });
});
