/**
 * Auditoria 05/12, D1 — a busca do topo (/api/busca) num PostgreSQL REAL (schema descartável, dados fictícios):
 *  - multiempresa: nada de outra empresa aparece, para ninguém (nem para o administrador);
 *  - permissão por grupo: cada grupo só vem para quem pode visualizar o módulo;
 *  - módulo desligado para a empresa: o grupo some, até para o administrador;
 *  - escopo "Ver só os próprios" de OS e de orçamentos: a mesma regra da lista (e a sugestão da lista também);
 *  - a OS de qualquer período é achada; a cancelada não (a regra da lista); limite pequeno por grupo;
 *  - cada item leva à ficha que existe (/clientes/[id], /ordens/[id], /equipamentos/[id], /orcamentos/[id]).
 *
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/decisoes-busca-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, type Permissoes } from "@/lib/permissoes";
import { LIMITE_POR_GRUPO } from "@/lib/busca/global";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_decisoes_busca_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 120_000 });

const PESSOAS: Record<string, { empresaId: string; permissoes: Permissoes; role: string }> = {
  uAdm: { empresaId: "e1", permissoes: {}, role: "ADMIN" },
  uGestor: { empresaId: "e1", role: "OPERADOR", permissoes: montarPermissoes({
    clientes: ["visualizar"], ordens: ["visualizar"], equipamentos: ["visualizar"], orcamentos: ["visualizar"],
  }) },
  // técnico com escopo restrito: só as OS (e os orçamentos) dele; sem Equipamentos
  uTec: { empresaId: "e1", role: "OPERADOR", permissoes: montarPermissoes({
    clientes: ["visualizar"], ordens: ["visualizar", "verSoProprios"], orcamentos: ["visualizar", "verSoProprios"],
  }) },
  uSoCli: { empresaId: "e1", role: "OPERADOR", permissoes: montarPermissoes({ clientes: ["visualizar"] }) },
  uNada: { empresaId: "e1", role: "OPERADOR", permissoes: montarPermissoes({ financeiro: ["visualizar"] }) },
  uOutra: { empresaId: "e2", permissoes: {}, role: "ADMIN" },
};
const logar = (id: string | null) => {
  if (!id) { sessao.atual = null; return; }
  const p = PESSOAS[id];
  sessao.atual = { user: { id, name: id, email: `${id}@ficticio.test`, empresaId: p.empresaId, role: p.role, permissoes: p.permissoes, tecnicoId: null } };
};

async function buscar(q: string) {
  const { GET } = await import("@/app/api/busca/route");
  const res: Response = await GET(new NextRequest(`http://localhost/api/busca?q=${encodeURIComponent(q)}`));
  return { status: res.status, json: await res.json() };
}
/** { grupo: [ids] } da resposta */
const porGrupo = (json: any) => Object.fromEntries((json.grupos ?? []).map((g: any) => [g.id, g.itens.map((i: any) => i.id).sort()]));

describe.skipIf(!URL_PG)("D1 — busca do topo (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Fictícia", cnpj: "12345678000190", email: "e1@ficticio.test" },
      { id: "e2", nome: "Outra Fictícia", cnpj: "98765432000110", email: "e2@ficticio.test" },
    ] });
    await prisma.usuario.createMany({ data: Object.entries(PESSOAS).map(([id, p]) => ({ id, empresaId: p.empresaId, nome: id, email: `${id}@ficticio.test`, senha: "x", role: p.role })) });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Polar Refrigeração Fictícia", cpfCnpj: "11222333000181" },
      { id: "c2", empresaId: "e2", nome: "Polar da Outra Empresa", cpfCnpj: "44555666000199" },
      ...Array.from({ length: 6 }, (_, i) => ({ id: `cx${i}`, empresaId: "e1", nome: `Mercado Zeta ${i}`, cpfCnpj: `0000000000000${i}` })),
    ] });
    await prisma.unidade.createMany({ data: [
      { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz" },
      { id: "un2", empresaId: "e2", clienteId: "c2", nome: "Matriz" },
    ] });
    await prisma.equipamento.createMany({ data: [
      { id: "eq1", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "Marca", modelo: "M1", nome: "Split Polar Sala" },
      { id: "eqE2", empresaId: "e2", unidadeId: "un2", tipo: "AR_CONDICIONADO_SPLIT", marca: "Marca", modelo: "M1", nome: "Split Polar Outra" },
    ] });
    const orc = (id: string, empresaId: string, clienteId: string, vendedorId: string, extra: object = {}) => ({
      id, empresaId, codigo: `ORC-${id}`, nome: `Reforma Polar ${id}`, clienteId, criadoPorId: vendedorId, vendedorId,
      status: "ENVIADO", tipo: "COMUM", tokenPublico: `tok-${id}`, totalGeral: 100, ...extra,
    });
    await prisma.orcamento.createMany({ data: [orc("oTec", "e1", "c1", "uTec"), orc("oGestor", "e1", "c1", "uGestor"), orc("oE2", "e2", "c2", "uOutra")] });
    const hoje = new Date();
    const umAnoAtras = new Date(hoje.getTime() - 400 * 86_400_000);
    const os = (id: string, empresaId: string, clienteId: string, criadoPorId: string, extra: object = {}) => ({
      id, empresaId, numero: `OS-${id}`, clienteId, descricao: `Limpeza Polar ${id}`, criadoPorId, previsaoConclusao: hoje, ...extra,
    });
    await prisma.ordemServico.createMany({ data: [
      os("osTec", "e1", "c1", "uTec"),
      os("osGestor", "e1", "c1", "uGestor"),
      os("osVelha", "e1", "c1", "uGestor", { previsaoConclusao: umAnoAtras }),
      os("osCancelada", "e1", "c1", "uGestor", { status: "CANCELADA" }),
      os("osE2", "e2", "c2", "uOutra"),
    ] });
    // Prova de 22/12: contas a receber, contas a pagar e fornecedores (e as telas) também são achados
    await prisma.contaReceber.createMany({ data: [
      { id: "cr1", empresaId: "e1", clienteId: "c1", numero: "CR-501", descricao: "Manutenção Gelo", valor: 450, dataVencimento: hoje },
      { id: "crExcl", empresaId: "e1", clienteId: "c1", numero: "CR-502", descricao: "Manutenção Gelo excluída", valor: 10, excluidaEm: hoje },
      { id: "crE2", empresaId: "e2", clienteId: "c2", numero: "CR-501", descricao: "Manutenção Gelo", valor: 99 },
    ] });
    await prisma.contaPagar.createMany({ data: [
      { id: "cp1", empresaId: "e1", numero: "CP-77", fornecedor: "Gelo Peças", descricao: "Gás R-410A", valorTotal: 300, saldoRestante: 300 },
      { id: "cpE2", empresaId: "e2", numero: "CP-77", fornecedor: "Gelo Peças", descricao: "Gás", valorTotal: 1, saldoRestante: 1 },
    ] });
    await prisma.fornecedor.createMany({ data: [
      { id: "f1", empresaId: "e1", nome: "Gelo Peças", documento: "11444777000161" },
      { id: "fE2", empresaId: "e2", nome: "Gelo Peças da Outra" },
    ] });
  }, 300_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("a OS, a atividade e o cliente são achados pelo telefone, pelo endereço e pela série", async () => {
    await prisma.cliente.createMany({ data: [
      { id: "cTel", empresaId: "e1", nome: "Padaria Fictícia", celular: "(62) 90000-1234" },
      { id: "cOutroDdd", empresaId: "e1", nome: "Farmácia Fictícia", telefone: "(11) 0000-1234" },
      { id: "cTelE2", empresaId: "e2", nome: "Padaria de Fora", celular: "(62) 90000-1234" },
    ] });
    await prisma.contatoCliente.create({ data: { empresaId: "e1", clienteId: "cOutroDdd", nome: "Contato Fictício", whatsapp: "62 98888-7777" } });
    await prisma.unidade.createMany({ data: [
      { id: "unTel", empresaId: "e1", clienteId: "cTel", nome: "Loja do centro", logradouro: "Avenida Inventada", numero: "120", bairro: "Setor Modelo" },
      { id: "unRecado", empresaId: "e1", clienteId: "cOutroDdd", nome: "Depósito", logradouro: "Avenida Inventada", numero: "98", telefone: "6233334444" },
    ] });
    await prisma.equipamento.create({ data: { id: "eqSerie", empresaId: "e1", unidadeId: "unRecado", tipo: "AR_CONDICIONADO_SPLIT", marca: "Marca", modelo: "M1", numeroSerie: "SN-AB1234X", patrimonio: "887766" } });
    const os = (id: string, empresaId: string, clienteId: string, unidadeId: string | null, criadoPorId: string) =>
      ({ id, empresaId, numero: `N-${id}`, clienteId, unidadeId, descricao: "Visita", criadoPorId });
    await prisma.ordemServico.createMany({ data: [os("osTel", "e1", "cTel", "unTel", "uAdm"), os("osRecado", "e1", "cOutroDdd", "unRecado", "uAdm"), os("osTelE2", "e2", "cTelE2", null, "uOutra")] });
    await prisma.atividadeOs.createMany({ data: [
      { id: "atTel", empresaId: "e1", ordemServicoId: "osTel", titulo: "Limpeza" }, { id: "atRecado", empresaId: "e1", ordemServicoId: "osRecado", titulo: "Limpeza" },
    ] });
    await prisma.atividadeEquipamento.create({ data: { atividadeId: "atRecado", equipamentoId: "eqSerie" } });

    const { whereOrdensDaLista } = await import("@/lib/listas/filtros-server");
    const { carregarAtividades } = await import("@/lib/atividades/lista-server");
    const quem = { id: "uAdm", role: "ADMIN", permissoes: {} };
    const ordens = async (busca: string) => (await prisma.ordemServico.findMany({ where: await whereOrdensDaLista("e1", { busca, periodo: "todos" }, new Date(), quem as any), select: { id: true } })).map((o: any) => o.id).sort();
    const atividades = async (busca: string) => (await carregarAtividades("e1", { busca }, new Date(), quem as any)).linhas.map((l: any) => l.id).sort();
    for (const [texto, os, at] of [
      // o telefone com e sem máscara, com DDI, sem o 9 e sem DDD; o de outro DDD com o mesmo final não entra
      ["(62) 90000-1234", ["osTel"], ["atTel"]], ["62900001234", ["osTel"], ["atTel"]], ["+55 62 90000-1234", ["osTel"], ["atTel"]], ["6200001234", ["osTel"], ["atTel"]],
      ["0000-1234", ["osRecado", "osTel"], ["atRecado", "atTel"]],
      // o do contato do cliente e o do local
      ["62988887777", ["osRecado"], ["atRecado"]], ["(62) 3333-4444", ["osRecado"], ["atRecado"]],
      ["setor modelo", ["osTel"], ["atTel"]], ["avenida inventada", ["osRecado", "osTel"], ["atRecado", "atTel"]],
      ["Avenida Inventada, 120", ["osTel"], ["atTel"]], ["avenida inventada nº 98", ["osRecado"], ["atRecado"]],
      ["ab1234", ["osRecado"], ["atRecado"]], ["887766", ["osRecado"], ["atRecado"]],
      ["N-osTel", ["osTel"], ["atTel"]], ["120", [], []],
    ] as const) {
      expect(await ordens(texto), `OS: ${texto}`).toEqual(os);
      expect(await atividades(texto), `atividade: ${texto}`).toEqual(at);
    }
    logar("uAdm");
    expect(porGrupo((await buscar("(62) 90000-1234")).json)).toMatchObject({ clientes: ["cTel"], ordens: ["osTel"] });
    expect(JSON.stringify((await buscar("(62) 90000-1234")).json)).not.toMatch(/E2|de Fora/);
  });

  it("sem sessão: 401", async () => {
    logar(null);
    expect((await buscar("polar")).status).toBe(401);
  });

  it("multiempresa: quem vê tudo na empresa 1 nunca vê a empresa 2, e vice-versa", async () => {
    logar("uGestor");
    const r = await buscar("polar");
    expect(r.status).toBe(200);
    expect(porGrupo(r.json)).toEqual({
      clientes: ["c1"], ordens: ["osGestor", "osTec", "osVelha"], equipamentos: ["eq1"], orcamentos: ["oGestor", "oTec"],
    });
    logar("uAdm");
    expect(JSON.stringify((await buscar("polar")).json)).not.toMatch(/c2|eqE2|oE2|osE2|Outra/);
    logar("uOutra");
    expect(porGrupo((await buscar("polar")).json)).toEqual({ clientes: ["c2"], ordens: ["osE2"], equipamentos: ["eqE2"], orcamentos: ["oE2"], receber: ["crE2"] });
  });

  it("grupos na ordem, com o título do módulo; cada item com rótulo, detalhe curto e link para a ficha existente", async () => {
    logar("uGestor");
    const { json } = await buscar("polar");
    expect(json.grupos.map((g: any) => [g.id, g.titulo])).toEqual([
      ["clientes", "Clientes"], ["ordens", "Ordens de serviço"], ["equipamentos", "Equipamentos"], ["orcamentos", "Orçamentos"],
    ]);
    const itens = json.grupos.flatMap((g: any) => g.itens.map((i: any) => ({ ...i, grupo: g.id })));
    expect(itens.find((i: any) => i.id === "osTec")).toEqual({ id: "osTec", rotulo: "OS-osTec", /* QA-17: sem "OS OS-" */ detalhe: "Polar Refrigeração Fictícia", nota: "Aberta · sem data", href: "/ordens/osTec", grupo: "ordens" });
    for (const i of itens) {
      expect(i.rotulo).toBeTruthy();
      expect(i.href).toBe(`/${i.grupo}/${i.id}`);
      expect(fs.existsSync(path.join(RAIZ, "app/(dashboard)", i.grupo, "[id]/page.tsx"))).toBe(true);
    }
  });

  it("permissão por grupo: só os grupos dos módulos que a pessoa pode visualizar", async () => {
    logar("uSoCli");
    expect(Object.keys(porGrupo((await buscar("polar")).json))).toEqual(["clientes"]);
    logar("uTec"); // sem Equipamentos
    expect(Object.keys(porGrupo((await buscar("polar")).json))).toEqual(["clientes", "ordens", "orcamentos"]);
    logar("uNada");
    expect((await buscar("polar")).json).toEqual({ grupos: [] });
  });

  it("escopo próprio: o técnico com 'Ver só os próprios' vê só a OS e o orçamento dele (nem pelo número do outro)", async () => {
    logar("uTec");
    const g = porGrupo((await buscar("polar")).json);
    expect(g.ordens).toEqual(["osTec"]);
    expect(g.orcamentos).toEqual(["oTec"]);
    expect((await buscar("OS-osGestor")).json).toEqual({ grupos: [] });
    expect((await buscar("ORC-oGestor")).json).toEqual({ grupos: [] });
    // o administrador nunca é limitado
    logar("uAdm");
    expect(porGrupo((await buscar("polar")).json).ordens).toEqual(["osGestor", "osTec", "osVelha"]);
  });

  it("a sugestão da lista de OS e de orçamentos segue o mesmo escopo", async () => {
    const { GET } = await import("@/app/api/listas/sugestoes/route");
    const sugestoes = async (lista: string, q: string) =>
      (await (await GET(new NextRequest(`http://localhost/api/listas/sugestoes?lista=${lista}&q=${q}`))).json()).sugestoes.map((s: any) => s.id).sort();
    logar("uTec");
    expect(await sugestoes("ordens", "polar")).toEqual(["osTec"]);
    expect(await sugestoes("orcamentos", "polar")).toEqual(["oTec"]);
    logar("uGestor"); // a busca da lista de OS olha todas, sem o recorte de três meses (23/12): a sugestão também acha a OS velha
    expect(await sugestoes("ordens", "polar")).toEqual(["osGestor", "osTec", "osVelha"]);
  });

  it("módulo desligado para a empresa: o grupo some, até para o administrador; religado, volta", async () => {
    const { esquecerModulos } = await import("@/lib/modulos/servidor");
    await prisma.empresaModulo.createMany({ data: [
      { empresaId: "e1", modulo: "equipamentos", ativo: false },
      { empresaId: "e1", modulo: "orcamentos", ativo: false },
    ] });
    esquecerModulos("e1");
    try {
      logar("uGestor");
      expect(Object.keys(porGrupo((await buscar("polar")).json))).toEqual(["clientes", "ordens"]);
      logar("uAdm");
      expect(Object.keys(porGrupo((await buscar("polar")).json))).toEqual(["clientes", "ordens", "receber"]);
      // a outra empresa não é afetada
      logar("uOutra");
      expect(Object.keys(porGrupo((await buscar("polar")).json))).toEqual(["clientes", "ordens", "equipamentos", "orcamentos", "receber"]);
    } finally {
      await prisma.empresaModulo.deleteMany({ where: { empresaId: "e1" } });
      esquecerModulos("e1");
    }
    logar("uGestor");
    expect(Object.keys(porGrupo((await buscar("polar")).json))).toEqual(["clientes", "ordens", "equipamentos", "orcamentos"]);
  });

  it("OS de qualquer período entra; a cancelada não (a regra da lista)", async () => {
    logar("uGestor");
    const ordens = porGrupo((await buscar("polar")).json).ordens;
    expect(ordens).toContain("osVelha");
    expect(ordens).not.toContain("osCancelada");
  });

  it("limite pequeno por grupo e nada com menos de 2 letras", async () => {
    logar("uGestor");
    const { json } = await buscar("zeta");
    expect(json.grupos).toHaveLength(1);
    expect(json.grupos[0].itens).toHaveLength(LIMITE_POR_GRUPO);
    expect((await buscar("p")).json).toEqual({ grupos: [] });
    expect((await buscar("  ")).json).toEqual({ grupos: [] });
  });

  it("OS pelo nome do prédio (24/12): local e rua, com ou sem acento, as últimas primeiro, com o caminho da lista inteira", async () => {
    await prisma.unidade.createMany({ data: [
      { id: "unP", empresaId: "e1", clienteId: "c1", nome: "Edifício Araçuaí", logradouro: "Rua 12" },
      { id: "unPE2", empresaId: "e2", clienteId: "c2", nome: "Edifício Araçuaí", logradouro: "Rua 12" },
    ] });
    const dia = (n: number) => new Date(Date.UTC(2026, 0, n));
    await prisma.ordemServico.createMany({ data: [
      ...Array.from({ length: 7 }, (_, i) => ({ id: `pr${i}`, empresaId: "e1", numero: `9${i}`, clienteId: "c1", unidadeId: "unP", descricao: "Limpeza", criadoPorId: i === 0 ? "uTec" : "uGestor", criadoEm: dia(i + 1) })),
      { id: "prE2", empresaId: "e2", numero: "90", clienteId: "c2", unidadeId: "unPE2", descricao: "Limpeza", criadoPorId: "uOutra" },
    ] });
    try {
      logar("uGestor");
      const grupo = (await buscar("edificio aracuai")).json.grupos.find((g: any) => g.id === "ordens");
      expect(grupo.itens.map((i: any) => i.id)).toEqual(["pr6", "pr5", "pr4", "pr3"]);
      expect(grupo.itens[0].detalhe).toBe("Edifício Araçuaí · Polar Refrigeração Fictícia");
      expect(grupo.verTudo).toBe("/ordens?busca=edificio+aracuai");
      // a lista que o "Ver tudo" abre traz as sete, mesmo as de um ano atrás, e nada da outra empresa
      const { whereOrdensDaLista } = await import("@/lib/listas/filtros-server");
      const naLista = async (busca: string) => (await prisma.ordemServico.findMany({ where: await whereOrdensDaLista("e1", { busca }), select: { id: true }, orderBy: { id: "asc" } })).map((o: any) => o.id);
      expect(await naLista("edificio aracuai")).toEqual(["pr0", "pr1", "pr2", "pr3", "pr4", "pr5", "pr6"]);
      expect(await naLista("rua 12")).toHaveLength(7);
      expect(await naLista("12")).toEqual([]); // só número: é a OS que se procura, não a rua
      // a API de OS e "Adicionar vínculo" acham pelos mesmos campos
      const { GET } = await import("@/app/api/ordens/route");
      const daApi = await (await GET(new NextRequest("http://localhost/api/ordens?busca=aracuai"))).json();
      expect(daApi).toHaveLength(7);
      const vinculos = await import("@/app/api/ordens/[id]/vinculos/route");
      const opcoes = (await (await vinculos.GET(new NextRequest("http://localhost/api/ordens/osTec/vinculos?buscar=aracuai"), { params: Promise.resolve({ id: "osTec" }) })).json()).opcoes;
      expect([opcoes.length, opcoes[0].cliente]).toEqual([7, "Edifício Araçuaí · Polar Refrigeração Fictícia"]);
      // "Ver só os próprios" vale também aqui
      logar("uTec");
      expect(porGrupo((await buscar("aracuai")).json).ordens).toEqual(["pr0"]);
    } finally {
      await prisma.ordemServico.deleteMany({ where: { unidadeId: { in: ["unP", "unPE2"] } } });
      await prisma.unidade.deleteMany({ where: { id: { in: ["unP", "unPE2"] } } });
    }
  });

  it("contas a receber, contas a pagar e fornecedores da empresa, cada grupo com a permissão da tela (prova de 22/12)", async () => {
    logar("uAdm");
    const r = (await buscar("gelo")).json;
    expect(porGrupo(r)).toEqual({ receber: ["cr1"], pagar: ["cp1"], fornecedores: ["f1"] });
    const itens = Object.fromEntries(r.grupos.flatMap((g: any) => g.itens.map((i: any) => [i.id, i])));
    expect(itens.cr1.href).toBe("/financeiro/contas-receber?conta=cr1");
    expect(itens.cr1.rotulo).toBe("CR-501 · Manutenção Gelo");
    expect(itens.cp1.href).toBe("/financeiro/contas-pagar?conta=cp1");
    expect(itens.f1.href).toBe("/financeiro/fornecedores?q=Gelo+Pe%C3%A7as");
    expect(porGrupo((await buscar("CP-77")).json)).toEqual({ pagar: ["cp1"] });
    expect(porGrupo((await buscar("11.444.777/0001-61")).json)).toEqual({ fornecedores: ["f1"] });
    // Financeiro › Visualizar sem Contas a receber: as despesas e os fornecedores, sem as receitas
    logar("uNada");
    expect(porGrupo((await buscar("gelo")).json)).toEqual({ pagar: ["cp1"], fornecedores: ["f1"] });
    // Sem o financeiro: nada disso
    logar("uGestor");
    expect((await buscar("gelo")).json).toEqual({ grupos: [] });
    logar("uOutra");
    expect(porGrupo((await buscar("gelo")).json)).toEqual({ receber: ["crE2"], pagar: ["cpE2"], fornecedores: ["fE2"] });
  });

  it("as telas vêm primeiro, só as que a pessoa pode abrir (a busca de funcionalidades)", async () => {
    logar("uNada");
    const r = (await buscar("conciliação")).json;
    expect(r.grupos[0].id).toBe("telas");
    expect(r.grupos[0].itens.map((i: any) => i.href)).toContain("/financeiro/contas-financeiras");
    logar("uSoCli");
    expect(JSON.stringify((await buscar("conciliação")).json)).not.toContain("/financeiro/");
  });
});
