/**
 * Frivo IA no app: o "Antes de começar" no PostgreSQL REAL e pela rota real do retrato da atividade (dados fictícios):
 *  - cada assunto: reclamação aberta, chamado aberto do cliente, pendência da última visita, medição fora da faixa,
 *    última visita (a mesma do "Atendimento anterior": só o título, com a atividade para abrir o cartão);
 *  - isolamento: outra empresa e outra unidade não entram; a ocorrência desta visita também não;
 *  - perfil técnico: sem telefone e sem valor em reais; sem Equipamentos › Visualizar, sem medição;
 *  - módulo Frivo IA desligado ou nada no local: `antes` nulo (o bloco não aparece).
 *   PG_TESTE_URL="postgresql://postgres@localhost:5433/frivo" npx vitest run tests/unit/antes-de-comecar-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, type Permissoes } from "@/lib/permissoes";
import { dataCurta } from "@/lib/tecnico/continuidade";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_antes_comecar_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("@/lib/push/servidor", async (orig) => ({
  ...(await orig<typeof import("@/lib/push/servidor")>()),
  usuariosComAparelho: vi.fn(async () => []),
  enviarPush: vi.fn(async () => ({ enviados: 0 })),
}));

/** O Beto (técnico) com o aparelho; `permissoes` troca o perfil */
const comoBeto = (permissoes: Permissoes = PRESETS.TECNICO) => {
  sessao.atual = { user: { id: "uBeto", name: "Beto", email: "ubeto@exemplo.test", empresaId: "e1", role: "TECNICO", permissoes, tecnicoId: "tBeto" } };
};
const SEM_EQUIPAMENTOS: Permissoes = { ...PRESETS.TECNICO, equipamentos: {} };

async function retrato(atividadeId: string) {
  const mod = await import("@/app/api/tecnico/atividades/[atividadeId]/route");
  const res: Response = await mod.GET(new NextRequest("http://localhost/api/x"), { params: Promise.resolve({ atividadeId }) });
  expect(res.status).toBe(200);
  return res.json();
}

describe.skipIf(!URL_PG)("Antes de começar: os registros do local no retrato do app (PostgreSQL real)", () => {
  let prisma: any;
  let n = 0;
  const agora = new Date();
  const dias = (d: number) => new Date(agora.getTime() - d * 86_400_000);
  /** A data sem hora (ocorrência) como o banco guarda */
  const dia = (d: number) => new Date(`${dias(d).toISOString().slice(0, 10)}T00:00:00.000Z`);
  const curtaDia = (d: number) => dataCurta(`${dias(d).toISOString().slice(0, 10)}T12:00:00.000Z`);

  async function os(empresaId: string, unidadeId: string | null, extra: Record<string, unknown> = {}) {
    const id = `os${++n}`;
    await prisma.ordemServico.create({ data: { id, empresaId, numero: `OS-${8000 + n}`, clienteId: empresaId === "e1" ? "c1" : "c2", unidadeId, criadoPorId: empresaId === "e1" ? "uAna" : "uOutra", descricao: "Manutenção", status: "EM_ANDAMENTO", ...extra } });
    return id;
  }
  async function atividade(osId: string, status: string, eqs: { id: string; situacao?: string; necessidade?: string }[], extra: Record<string, unknown> = {}, empresaId = "e1") {
    const id = `a${++n}`;
    const tecnicoId = (extra.tecnicoId as string | undefined) ?? (empresaId === "e1" ? "tAna" : null);
    await prisma.atividadeOs.create({ data: {
      id, empresaId, ordemServicoId: osId, titulo: `Atividade ${n}`, status, dataAgendada: dias(200), criadoEm: dias(200),
      ...(tecnicoId && { tecnicoId, tecnicosEquipe: { create: [{ tecnicoId }] } }), ...extra,
    } });
    if (eqs.length) await prisma.atividadeEquipamento.createMany({ data: eqs.map((e) => ({ atividadeId: id, equipamentoId: e.id, feito: status === "CONCLUIDA", situacao: e.situacao ?? null, necessidade: e.necessidade ?? null })) });
    return id;
  }
  /** Uma visita concluída há `d` dias numa OS nova do local */
  async function visita(d: number, eqs: { id: string; situacao?: string; necessidade?: string }[], extra: Record<string, unknown> = {}, unidadeId = "un1", empresaId = "e1") {
    const o = await os(empresaId, unidadeId);
    return atividade(o, "CONCLUIDA", eqs, { concluidaEm: dias(d), ...extra }, empresaId);
  }
  async function medicao(atividadeId: string, equipamentoId: string, extra: Record<string, unknown>, empresaId = "e1") {
    await prisma.checklistResposta.create({ data: { empresaId, atividadeId, equipamentoId, itemId: empresaId === "e1" ? "ci1" : "ciX", textoItem: "Pressão de sucção", respondidoEm: dias(10), ...extra } });
  }
  async function ocorrencia(tipo: string, descricao: string, extra: Record<string, unknown> = {}) {
    await prisma.pmocOcorrencia.create({ data: { empresaId: "e1", tipo, descricao, data: dia(3), gravidade: "MEDIA", clienteId: "c1", unidadeId: "un1", ...extra } });
  }
  /** A atividade do Beto, agendada, numa OS nova da unidade, com o Split Recepção */
  async function doBeto(unidadeId: string | null = "un1") {
    const o = await os("e1", unidadeId);
    return { os: o, a: await atividade(o, "AGENDADA", [{ id: "eq1" }], { tecnicoId: "tBeto", dataAgendada: dias(-1), criadoEm: dias(0) }) };
  }
  /** Fase 4: o número da OS da atividade (o "Onde ver" da linha) */
  const numeroDa = async (atividadeId: string) => (await prisma.atividadeOs.findUnique({ where: { id: atividadeId }, select: { ordemServico: { select: { numero: true } } } })).ordemServico.numero as string;
  const limpar = async () => {
    await prisma.pmocOcorrencia.deleteMany({});
    await prisma.checklistResposta.deleteMany({});
    await prisma.atividadeOs.deleteMany({});
    await prisma.ordemServico.deleteMany({});
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await import("@/app/api/tecnico/atividades/[atividadeId]/route");

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Empresa Exemplo", cnpj: "12.345.678/0001-90", email: "contato@exemplo.test" },
      { id: "e2", nome: "Outra Empresa", cnpj: "98.765.432/0001-10", email: "outra@exemplo.test" },
    ] });
    const usuario = (id: string, nome: string, empresaId = "e1") => ({ id, empresaId, nome, email: `${id.toLowerCase()}@exemplo.test`, senha: "x", role: "TECNICO" });
    await prisma.usuario.createMany({ data: [usuario("uAna", "Ana Lima"), usuario("uBeto", "Beto Souza"), usuario("uOutra", "Outra Pessoa", "e2")] });
    await prisma.configuracao.createMany({ data: [{ empresaId: "e1", appOsSimultaneas: "LIVRE" }, { empresaId: "e2" }] });
    // Frivo IA nasce desligado: a e1 ligou, a e2 não
    await prisma.empresaModulo.create({ data: { empresaId: "e1", modulo: "frivoIa", ativo: true } });
    for (const [id, nome, cpf, email] of [["tAna", "Ana Lima", "1", "uana"], ["tBeto", "Beto Souza", "2", "ubeto"]]) {
      await prisma.tecnico.create({ data: { id, empresaId: "e1", nome, cpf, telefone: "1", email: `${email}@exemplo.test` } });
    }
    await prisma.cliente.createMany({ data: [{ id: "c1", empresaId: "e1", nome: "Mercado Exemplo", cpfCnpj: "1" }, { id: "c2", empresaId: "e2", nome: "Cliente da Outra", cpfCnpj: "2" }] });
    await prisma.unidade.createMany({ data: [
      { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Loja Centro" },
      { id: "un2", empresaId: "e1", clienteId: "c1", nome: "Loja Norte" },
      { id: "unX", empresaId: "e2", clienteId: "c2", nome: "Loja da Outra" },
    ] });
    await prisma.tipoEquipamentoCustom.createMany({ data: [{ id: "te1", empresaId: "e1", nome: "Split" }, { id: "teX", empresaId: "e2", nome: "Split" }] });
    await prisma.checklistTipoItem.createMany({ data: [
      { id: "ci1", empresaId: "e1", tipoEquipamentoId: "te1", texto: "Pressão de sucção", unidade: "psi" },
      { id: "ciX", empresaId: "e2", tipoEquipamentoId: "teX", texto: "Pressão de sucção", unidade: "psi" },
    ] });
    const eq = (id: string, nome: string, unidadeId: string, empresaId = "e1") => ({ id, empresaId, unidadeId, tipo: "AR_CONDICIONADO_SPLIT", marca: "Marca", modelo: "M1", nome, tipoEquipamentoId: empresaId === "e1" ? "te1" : "teX" });
    await prisma.equipamento.createMany({ data: [eq("eq1", "Split Recepção", "un1"), eq("eq2", "Split Copa", "un1"), eq("eq9", "Split Norte", "un2"), eq("eqX", "Split da Outra", "unX", "e2")] });
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("nada no local: sem bloco", async () => {
    await limpar();
    const b = await doBeto();
    comoBeto();
    expect((await retrato(b.a)).antes).toBeNull();
  });

  it("reclamação, pendência da última visita e medição fora da faixa: 3 linhas, sem telefone nem valor; a última visita fica de fora", async () => {
    await limpar();
    const aV = await visita(10, [{ id: "eq1", situacao: "COM_RESTRICAO", necessidade: "Trocar o capacitor, orçado em R$ 350,00" }], { resumo: "Limpeza dos splits" });
    await medicao(aV, "eq1", { valor: 45, unidade: "psi", foraDaFaixa: true, faixaMin: 55, faixaMax: 75 });
    await ocorrencia("RECLAMACAO", "Ar não gela; retornar no (11) 97777-6666", { atividadeId: aV });
    const nV = await numeroDa(aV);
    const b = await doBeto();
    comoBeto();
    const r = await retrato(b.a);
    expect(r.antes.linhas).toEqual([
      { assunto: "cliente", texto: `Reclamação aberta em ${curtaDia(3)}: Ar não gela; retornar no`, conferir: `Ocorrências do local, ${nV}` },
      { assunto: "pendente", texto: `Split Recepção ficou em atenção em ${dataCurta(dias(10).toISOString())}: Trocar o capacitor, orçado em`, conferir: `${nV}, visita de ${dataCurta(dias(10).toISOString())}` },
      { assunto: "medicao", texto: `Split Recepção, ${dataCurta(dias(10).toISOString())}: Pressão de sucção 45 psi fora da faixa`, conferir: `${nV}, checklist de ${dataCurta(dias(10).toISOString())}` },
    ]);
    expect(JSON.stringify(r.antes)).not.toMatch(/97777|R\$|350/);
  });

  it("sem Equipamentos › Visualizar: a medição não sai (a regra do histórico da ficha); a última visita entra no lugar", async () => {
    await limpar();
    const aV = await visita(10, [{ id: "eq1" }], { resumo: "Limpeza dos splits" });
    await medicao(aV, "eq1", { valor: 45, unidade: "psi", foraDaFaixa: true });
    const b = await doBeto();
    comoBeto(SEM_EQUIPAMENTOS);
    const r = await retrato(b.a);
    expect(r.antes.linhas.map((l: any) => l.assunto)).toEqual(["visita"]);
    comoBeto();
    expect((await retrato(b.a)).antes.linhas.map((l: any) => l.assunto)).toEqual(["medicao", "visita"]);
  });

  it("a última visita igual ao 'Atendimento anterior': só o título, com a atividade (a tela abre o cartão); o recado dela não se repete", async () => {
    await limpar();
    const aV = await visita(10, [{ id: "eq1" }], { resumo: "Limpeza dos splits", recadoProxima: "Levar escada", recadoProximaPorId: "uAna", recadoProximaEm: dias(10) });
    const b = await doBeto();
    comoBeto();
    const r = await retrato(b.a);
    expect(r.continuidade.anterior.id).toBe(aV);
    const titulo = (await prisma.atividadeOs.findUnique({ where: { id: aV }, select: { titulo: true } })).titulo;
    expect(r.antes.linhas).toEqual([{ assunto: "visita", texto: `Última visita em ${dataCurta(dias(10).toISOString())}: ${titulo}`, atividadeId: aV, conferir: await numeroDa(aV) }]);
  });

  it("com o cartão e uma visita mais nova no local (outro equipamento): a linha é a do cartão (sem duas 'últimas visitas')", async () => {
    await limpar();
    const aV = await visita(10, [{ id: "eq1" }], { resumo: "Limpeza do Split Recepção" });
    await visita(2, [{ id: "eq2" }], { resumo: "Só no Split Copa" });
    const b = await doBeto();
    comoBeto();
    const r = await retrato(b.a);
    expect(r.continuidade.anterior.id).toBe(aV);
    const titulo = (await prisma.atividadeOs.findUnique({ where: { id: aV }, select: { titulo: true } })).titulo;
    expect(r.antes.linhas).toEqual([{ assunto: "visita", texto: `Última visita em ${dataCurta(dias(10).toISOString())}: ${titulo}`, atividadeId: aV, conferir: await numeroDa(aV) }]);
  });

  it("a última visita que não é a do cartão (sem equipamento em comum): o resumo e o recado dela", async () => {
    await limpar();
    const aV = await visita(20, [{ id: "eq2" }], { resumo: "Troca do capacitor", recadoProxima: "Chave com o zelador", recadoProximaEm: dias(20) });
    const b = await doBeto();
    comoBeto();
    const r = await retrato(b.a);
    expect(r.continuidade.anterior).toBeNull();
    expect(r.antes.linhas).toEqual([
      { assunto: "pendente", texto: `Recado de ${dataCurta(dias(20).toISOString())}: Chave com o zelador`, conferir: `${await numeroDa(aV)}, visita de ${dataCurta(dias(20).toISOString())}` },
      { assunto: "visita", texto: `Última visita em ${dataCurta(dias(20).toISOString())}: Troca do capacitor`, atividadeId: aV, conferir: await numeroDa(aV) },
    ]);
  });

  it("chamado aberto do cliente em outra OS do local (sem o rodapé de contato do QR Code); o desta OS e os fechados não", async () => {
    await limpar();
    const oCh = await os("e1", "un1", { origem: "PORTAL_CLIENTE", status: "AGUARDANDO_ATENDIMENTO", chamadoNumero: "CH-77", chamadoAbertoEm: dias(2),
      descricao: "Split da copa pingando\n\n[Chamado via QR Code] Solicitante: Ana · E-mail: ana@cliente.test · Telefone: (11) 97777-6666" });
    await os("e1", "un1", { origem: "PORTAL_CLIENTE", status: "CONCLUIDA", descricao: "Antigo" });
    await os("e1", "un1", { origem: "PORTAL_CLIENTE", status: "CANCELADA", descricao: "Recusado" });
    const o = await os("e1", "un1", { origem: "PORTAL_CLIENTE", status: "AGENDADA", descricao: "Este mesmo" });
    const a = await atividade(o, "AGENDADA", [{ id: "eq1" }], { tecnicoId: "tBeto", dataAgendada: dias(-1), criadoEm: dias(0) });
    comoBeto();
    const r = await retrato(a);
    expect(r.antes.linhas).toEqual([{ assunto: "cliente", texto: `Chamado CH-77 aberto em ${dataCurta(dias(2).toISOString())}: Split da copa pingando`,
      conferir: (await prisma.ordemServico.findUnique({ where: { id: oCh }, select: { numero: true } })).numero }]);
  });

  it("isolamento: outra empresa e outra unidade não entram; nem a ocorrência desta visita, a resolvida ou a dispensada", async () => {
    await limpar();
    // outra unidade da mesma empresa
    await visita(5, [{ id: "eq9", situacao: "PARADO" }], { resumo: "Na Loja Norte" }, "un2");
    await ocorrencia("RECLAMACAO", "Da Loja Norte", { unidadeId: "un2" });
    await os("e1", "un2", { origem: "PORTAL_CLIENTE", status: "AGUARDANDO_ATENDIMENTO", descricao: "Chamado da Loja Norte" });
    // outra empresa
    const aX = await visita(5, [{ id: "eqX", situacao: "PARADO" }], { resumo: "Da outra empresa" }, "unX", "e2");
    await medicao(aX, "eqX", { valor: 1, foraDaFaixa: true }, "e2");
    await prisma.pmocOcorrencia.create({ data: { empresaId: "e2", tipo: "RECLAMACAO", descricao: "Da outra", data: dia(1), gravidade: "MEDIA", clienteId: "c2", unidadeId: "unX" } });
    const b = await doBeto();
    // a desta visita, a resolvida e a dispensada
    await ocorrencia("ATENCAO", "Aberta agora nesta visita", { atividadeId: b.a, equipamentoId: "eq1" });
    await ocorrencia("RECLAMACAO", "Já resolvida", { situacao: "RESOLVIDA" });
    await ocorrencia("RECLAMACAO", "Dispensada", { dispensadaEm: dias(1) });
    comoBeto();
    expect((await retrato(b.a)).antes).toBeNull();
    // a ocorrência de atenção de outra visita, no mesmo local, entra (com o nome do equipamento)
    await ocorrencia("ATENCAO", "Ruído no compressor", { equipamentoId: "eq2" });
    expect((await retrato(b.a)).antes.linhas).toEqual([{ assunto: "pendente", texto: `Split Copa em atenção desde ${curtaDia(3)}: Ruído no compressor`, conferir: "Ocorrências do local" }]);
  });

  it("visita desta atividade encerrada antes como 'Não concluída' e já reagendada: o motivo entra como pendência", async () => {
    await limpar();
    const b = await doBeto();
    await prisma.atividadePausa.create({ data: {
      empresaId: "e1", atividadeId: b.a, motivo: "Cliente ausente", observacao: "Portaria fechada", inicio: dias(4), fim: dias(4), naoConcluida: true, clientId: `p${++n}`,
    } });
    comoBeto();
    expect((await retrato(b.a)).antes.linhas).toEqual([{ assunto: "pendente", texto: `Visita de ${dataCurta(dias(4).toISOString())} não concluída: Cliente ausente, Portaria fechada` }]);
  });

  it("Ocorrências desligada na empresa: a reclamação não entra; módulo Frivo IA desligado: sem bloco", async () => {
    await limpar();
    await visita(10, [{ id: "eq1" }], { resumo: "Limpeza" });
    await ocorrencia("RECLAMACAO", "Não gela");
    const b = await doBeto();
    comoBeto();
    expect((await retrato(b.a)).antes.linhas.map((l: any) => l.assunto)).toEqual(["cliente", "visita"]);
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { ocorrenciasLigadas: false } });
    try {
      expect((await retrato(b.a)).antes.linhas.map((l: any) => l.assunto)).toEqual(["visita"]);
    } finally {
      await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { ocorrenciasLigadas: true } });
    }
    const { esquecerModulos } = await import("@/lib/modulos/servidor");
    for (const mudar of [
      () => prisma.empresaModulo.updateMany({ where: { empresaId: "e1", modulo: "frivoIa" }, data: { ativo: false } }),
      // nunca ligado (o padrão do módulo é desligado)
      () => prisma.empresaModulo.deleteMany({ where: { empresaId: "e1", modulo: "frivoIa" } }),
    ]) {
      await mudar();
      esquecerModulos();
      const r = await retrato(b.a);
      expect(r.antes).toBeNull();
      expect(r.continuidade.anterior).toBeTruthy(); // o resto do retrato segue igual
    }
    await prisma.empresaModulo.create({ data: { empresaId: "e1", modulo: "frivoIa", ativo: true } });
    esquecerModulos();
    expect((await retrato(b.a)).antes).not.toBeNull();
  });
});
