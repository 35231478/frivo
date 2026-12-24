/**
 * Varredura de acesso 22/12 (docs/varredura/acesso-22-12.md), parte 1: a OS, o orçamento, a obra, o contrato, o pedido
 * de compra e os avisos. Dois vendedores na mesma empresa, um deles com "Ver só os próprios", e quem não vê o dinheiro.
 *
 *   PG_TESTE_URL="postgresql://…/frivo_qa" npx vitest run tests/unit/seg-varredura2-operacional-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Permissoes } from "@/lib/permissoes";
import { URL_PG, bancoDeTeste, chamarRota, desligar, ligar, logarComo } from "../util/modulos-pg";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("web-push", () => ({ default: { setVapidDetails: vi.fn(), sendNotification: vi.fn(async () => ({ statusCode: 201 })) } }));
vi.setConfig({ testTimeout: 60_000 });

const banco = bancoDeTeste("teste_varr2_op");
const V = { visualizar: true };
/** Vendedor com "Ver só os próprios" em OS e orçamentos */
const PROPRIOS = {
  dashboard: V, clientes: V, equipamentos: V, contratos: V, projetos: V, pmoc: { visualizar: true, editar: true },
  ordens: { visualizar: true, editar: true, criar: true, verSoProprios: true },
  orcamentos: { visualizar: true, criar: true, editar: true, verSoProprios: true },
} as unknown as Permissoes;
/** Vê as OS da empresa, sem financeiro nem orçamentos */
const SO_OS = { dashboard: V, clientes: V, contratos: V, ordens: { visualizar: true, editar: true } } as unknown as Permissoes;
const comoVendedor = () => logarComo(sessao, { id: "uV1", role: "GERENTE", permissoes: PROPRIOS });
const comoSoOs = () => logarComo(sessao, { id: "uOs", role: "GERENTE", permissoes: SO_OS });
const comoTecnico = () => logarComo(sessao, { id: "uTec", role: "TECNICO", tecnicoId: "t1", permissoes: { ordens: { visualizar: true, editar: true, criar: true }, dashboard: V } as unknown as Permissoes });

describe.skipIf(!URL_PG)("Varredura de acesso 22/12: operação (PostgreSQL real)", () => {
  let p: any;
  beforeAll(async () => {
    p = await banco.subir();
    await p.empresa.create({ data: { id: "e1", nome: "Clima Fictícia", cnpj: "1", email: "e@clima.ficticio" } });
    await p.perfilAcesso.createMany({ data: [
      { id: "pV", empresaId: "e1", nome: "Vendedor", permissoes: PROPRIOS }, { id: "pOs", empresaId: "e1", nome: "Só OS", permissoes: SO_OS },
    ] });
    for (const [id, role, perfilAcessoId] of [["uAdmin", "ADMIN", null], ["uV1", "GERENTE", "pV"], ["uV2", "GERENTE", "pV"], ["uOs", "GERENTE", "pOs"], ["uTec", "TECNICO", null]] as const)
      await p.usuario.create({ data: { id, empresaId: "e1", nome: id, email: `${id}@clima.ficticio`, senha: "x", role, perfilAcessoId } });
    await p.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "Téo", cpf: "1", telefone: "1", email: "uTec@clima.ficticio" } });
    await p.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Cliente Fictício", cpfCnpj: "11", telefone: "1" } });
    await p.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz" } });
    await p.contrato.create({ data: { id: "ct1", empresaId: "e1", clienteId: "c1", numero: "CT-1", valorMensal: 900, dataInicio: new Date("2026-01-01"), tipo: "MANUTENCAO_COMPLETA" } });
    for (const [id, vendedorId] of [["osV1", "uV1"], ["osV2", "uV2"]] as const) {
      await p.ordemServico.create({ data: { id, empresaId: "e1", numero: id, clienteId: "c1", unidadeId: "un1", contratoId: "ct1", descricao: `Serviço ${id}`, criadoPorId: "uAdmin", vendedorId } });
      await p.atividadeOs.create({ data: { id: `at-${id}`, empresaId: "e1", ordemServicoId: id, tecnicoId: "t1", titulo: "Visita", dataAgendada: new Date() } });
      await p.orcamento.create({ data: { id: `orc-${id}`, empresaId: "e1", codigo: `ORC-${id}`, clienteId: "c1", criadoPorId: "uAdmin", vendedorId, nome: `Orçamento ${id}`, totalGeral: 4321, tokenPublico: `tok-${id}`, ordensServico: { create: { ordemServicoId: id } } } });
      await p.osPrazo.create({ data: { id: `pz-${id}`, ordemServicoId: id, nome: "Prazo", status: "ATIVO", etapas: { create: { ordem: 1, nome: "Etapa 1", prazoLimite: new Date(), status: "EM_ANDAMENTO" } } } });
    }
    await p.projeto.create({ data: { id: "pj1", empresaId: "e1", clienteId: "c1", numero: "OB-1", titulo: "Obra" } });
    await p.projetoOs.createMany({ data: [{ empresaId: "e1", projetoId: "pj1", ordemServicoId: "osV1" }, { empresaId: "e1", projetoId: "pj1", ordemServicoId: "osV2" }] });
    await p.pedidoCompraInterno.create({ data: { id: "pc2", empresaId: "e1", numero: "PC-2", solicitanteId: "uAdmin", ordemServicoId: "osV2" } });
    await p.pmoc.create({ data: { id: "pm1", empresaId: "e1", clienteId: "c1", unidadeId: "un1", nome: "PM-1", dataInicio: new Date("2026-01-01"), dataExpiracao: new Date("2027-01-01") } });
    await p.equipamento.create({ data: { id: "eq1", empresaId: "e1", unidadeId: "un1", nome: "Split", tipo: "AR_CONDICIONADO_SPLIT", marca: "Marca", modelo: "M1" } });
    await p.fotoAtendimento.create({ data: { id: "f2", empresaId: "e1", atividadeId: "at-osV2", equipamentoId: "eq1", url: "data:image/png;base64,iVBORw0KGgo=" } });
  }, 240_000);
  afterAll(() => banco.descer());

  it("a OS não leva o valor nem o link público do orçamento para quem não vê Orçamentos", async () => {
    comoSoOs();
    const r = await chamarRota("ordens/[id]", "GET", undefined, { id: "osV1" });
    expect(r.status).toBe(200);
    expect(JSON.stringify(r.json)).not.toMatch(/4321|tok-osV1/);
    logarComo(sessao);
    expect(JSON.stringify((await chamarRota("ordens/[id]", "GET", undefined, { id: "osV1" })).json)).toContain("4321");
  });

  it("os orçamentos da OS pedem Orçamentos › Visualizar", async () => {
    comoSoOs();
    expect((await chamarRota("ordens/[id]/orcamentos", "GET", undefined, { id: "osV1" })).status).toBe(403);
    comoVendedor();
    const r = await chamarRota("ordens/[id]/orcamentos", "GET", undefined, { id: "osV1" });
    expect(r.status).toBe(200);
    expect(JSON.stringify(r.json)).not.toContain("orc-osV2");
  });

  it("orçamento novo: a OS de outro vendedor não abre no formulário nem entra no orçamento", async () => {
    comoVendedor();
    expect((await chamarRota("orcamentos/form-dados", "GET", undefined, {}, "?osId=osV2")).status).toBe(404);
    expect((await chamarRota("orcamentos/form-dados", "GET", undefined, {}, "?osId=osV1")).status).toBe(200);
    const corpo = (os: string) => ({ clienteId: "c1", nome: "Novo", servicos: [{ descricao: "Limpeza", quantidade: 1, valorUnitario: 100 }], produtos: [], ordensServicoIds: [os] });
    expect((await chamarRota("orcamentos", "POST", corpo("osV2"))).status).toBe(404);
    expect(await p.orcamentoOs.count({ where: { ordemServicoId: "osV2" } })).toBe(1);
    const ok = await chamarRota("orcamentos", "POST", corpo("osV1"));
    expect(ok.status, JSON.stringify(ok.json)).toBe(201);
  });

  it("a obra lista só as OS do escopo", async () => {
    comoVendedor();
    const r = await chamarRota("projetos/[id]/os", "GET", undefined, { id: "pj1" });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(JSON.stringify(r.json)).toContain("osV1");
    expect(JSON.stringify(r.json)).not.toContain("osV2");
  });

  it("o pedido de compra da OS de outro vendedor não abre pela OS", async () => {
    comoVendedor();
    expect((await chamarRota("pedidos-compra/[id]", "GET", undefined, { id: "pc2" })).status).toBe(403);
    expect((await chamarRota("pedidos-compra/[id]/cotacoes", "GET", undefined, { id: "pc2" })).status).toBe(403);
    expect((await chamarRota("pedidos-compra", "GET", undefined, {}, "?ordemServicoId=osV2")).status).toBe(404);
    logarComo(sessao);
    expect((await chamarRota("pedidos-compra/[id]", "GET", undefined, { id: "pc2" })).status).toBe(200);
  });

  it("a ocorrência do PMOC oferece e aceita só as OS do escopo", async () => {
    comoVendedor();
    const r = await chamarRota("pmocs/[id]/ocorrencias", "GET", undefined, { id: "pm1" });
    expect(r.json.ordens.map((o: any) => o.id)).toEqual(["osV1"]);
    const corpo = (os: string) => ({ data: "2026-12-01", descricao: "Ruído", gravidade: "MEDIA", situacao: "ABERTA", equipamentoId: null, ordemServicoId: os });
    expect((await chamarRota("pmocs/[id]/ocorrencias", "POST", corpo("osV2"), { id: "pm1" })).status).toBe(400);
  });

  it("PMOC sem OS › Visualizar: não oferece nem aceita OS; a já ligada continua na ocorrência", async () => {
    const corpo = (os: string | null, descricao = "Ruído") => ({ data: "2026-12-01", descricao, gravidade: "MEDIA", situacao: "ABERTA", equipamentoId: null, ordemServicoId: os });
    logarComo(sessao);
    const criada = await chamarRota("pmocs/[id]/ocorrencias", "POST", corpo("osV2"), { id: "pm1" });
    expect(criada.status, JSON.stringify(criada.json)).toBe(201);
    logarComo(sessao, { id: "uOs", role: "GERENTE", permissoes: { pmoc: { visualizar: true, editar: true } } as unknown as Permissoes });
    expect((await chamarRota("pmocs/[id]/ocorrencias", "GET", undefined, { id: "pm1" })).json.ordens).toEqual([]);
    expect((await chamarRota("pmocs/[id]/ocorrencias", "POST", corpo("osV1"), { id: "pm1" })).status).toBe(400);
    const editada = await chamarRota("pmocs/[id]/ocorrencias/[ocorrenciaId]", "PUT", corpo("osV2", "Ruído forte"), { id: "pm1", ocorrenciaId: criada.json.id });
    expect(editada.status, JSON.stringify(editada.json)).toBe(200);
  });

  it("obra: a OS de outro vendedor não é oferecida, ligada nem desligada", async () => {
    const editor = { ...PROPRIOS, projetos: { visualizar: true, editar: true } } as unknown as Permissoes;
    for (const [id, vendedorId] of [["OS-901", "uV1"], ["OS-902", "uV2"]] as const)
      await p.ordemServico.create({ data: { id, empresaId: "e1", numero: id, clienteId: "c1", unidadeId: "un1", descricao: id, criadoPorId: "uAdmin", vendedorId } });
    const alheio = await p.projetoOs.create({ data: { empresaId: "e1", projetoId: "pj1", origem: "VINCULADA", ordemServicoId: (await p.ordemServico.create({ data: { id: "OS-903", empresaId: "e1", numero: "OS-903", clienteId: "c1", unidadeId: "un1", descricao: "x", criadoPorId: "uAdmin", vendedorId: "uV2" } })).id } });
    logarComo(sessao, { id: "uV1", role: "GERENTE", permissoes: editor });
    const c = await chamarRota("projetos/[id]/os/candidatas", "GET", undefined, { id: "pj1" });
    expect(c.json.os.map((o: any) => o.id)).toEqual(["OS-901"]);
    expect((await chamarRota("projetos/[id]/os", "POST", { numero: "OS-902", etapaId: null }, { id: "pj1" })).status).toBe(404);
    expect((await chamarRota("projetos/[id]/os/[vinculoId]", "DELETE", undefined, { id: "pj1", vinculoId: alheio.id })).status).toBe(404);
    const ok = await chamarRota("projetos/[id]/os", "POST", { numero: "OS-901", etapaId: null }, { id: "pj1" });
    expect(ok.status, JSON.stringify(ok.json)).toBe(201);
  });

  it("sugestões de item do orçamento: só dos orçamentos do próprio vendedor", async () => {
    for (const [dono, preco] of [["osV1", 111], ["osV2", 222]] as const) for (const n of [1, 2]) {
      const o = await p.orcamento.create({ data: { empresaId: "e1", codigo: `SUG-${dono}-${n}`, clienteId: "c1", criadoPorId: "uAdmin", vendedorId: dono === "osV1" ? "uV1" : "uV2", nome: "Sugestão", tokenPublico: `sug-${dono}-${n}` } });
      await p.orcamentoServico.create({ data: { orcamentoId: o.id, descricao: `Item ${dono}`, quantidade: 1, valorUnitario: preco, valorTotal: preco } });
    }
    const itens = async () => (await chamarRota("orcamentos/sugestoes", "GET", undefined, {}, "?clienteId=c1")).json.itens.map((i: any) => i.descricao).sort();
    comoVendedor();
    expect(await itens()).toEqual(["Item osV1"]);
    logarComo(sessao);
    expect(await itens()).toEqual(["Item osV1", "Item osV2"]);
  });

  it("a foto do atendimento segue o escopo da OS", async () => {
    comoVendedor();
    expect((await chamarRota("fotos-atendimento/[id]", "GET", undefined, { id: "f2" })).status).toBe(404);
    logarComo(sessao);
    expect((await chamarRota("fotos-atendimento/[id]", "GET", undefined, { id: "f2" })).status).toBe(200);
  });

  it("compartilhar uma OS que não é da empresa: não encontrada", async () => {
    logarComo(sessao);
    expect((await chamarRota("ordens/[id]/compartilhar", "GET", undefined, { id: "os-de-outra-empresa" })).status).toBe(404);
    expect((await chamarRota("ordens/[id]/compartilhar", "GET", undefined, { id: "osV1" })).status).toBe(200);
  });

  it("24/12: a janela Compartilhar diz para quem o e-mail vai, só a quem pode enviar; o técnico não vê o endereço", async () => {
    await p.relatorioOs.create({ data: { empresaId: "e1", ordemServicoId: "osV1", numero: "R-1", mesReferencia: 12, anoReferencia: 2026, tokenPublico: "tok-rel-1" } });
    await p.contatoCliente.create({ data: { id: "ctA", empresaId: "e1", clienteId: "c1", nome: "Ana", email: "ana@cliente.ficticio", principal: true } });
    await p.ordemServico.update({ where: { id: "osV1" }, data: { contatoOrigemId: "ctA" } });
    const para = async () => (await chamarRota("ordens/[id]/compartilhar", "GET", undefined, { id: "osV1" })).json;
    logarComo(sessao);
    expect(await para()).toMatchObject({ tipo: "relatorio", para: { cliente: "Cliente Fictício", emails: ["ana@cliente.ficticio"], motivo: null } });
    logarComo(sessao, { id: "uOs", role: "GERENTE", permissoes: { ordens: { visualizar: true } } as unknown as Permissoes });
    expect(await para()).toMatchObject({ tipo: "relatorio", para: null });
    comoTecnico();
    expect(JSON.stringify(await para())).not.toContain("ana@cliente.ficticio");
    logarComo(sessao);
    await p.cliente.update({ where: { id: "c1" }, data: { emailReceberOs: false } });
    expect((await para()).para).toEqual({ cliente: "Cliente Fictício", emails: [], motivo: "o cliente não recebe e-mails de OS (cadastro do cliente)" });
    await p.cliente.update({ where: { id: "c1" }, data: { emailReceberOs: true } });
  });

  it("app do técnico: as rotas do escritório recusam", async () => {
    comoTecnico();
    for (const [rota, metodo, params] of [
      ["solicitacoes", "GET", {}], ["solicitacoes/contador", "GET", {}], ["pedidos-compra", "GET", {}], ["pedidos-compra/[id]/cotacoes", "GET", { id: "pc2" }],
      ["pedidos-compra/[id]/cotacoes", "POST", { id: "pc2" }], ["pedidos-compra/[id]/cotacoes/[cotacaoId]/[acao]", "POST", { id: "pc2", cotacaoId: "c1", acao: "escolher" }],
      ["ordens", "POST", {}],
      ["os-prazos/[id]", "DELETE", { id: "pz-osV1" }], ["os-prazos/[id]/avancar", "POST", { id: "pz-osV1" }],
      ["unidades", "GET", {}], ["unidades/[id]", "GET", { id: "un1" }], ["ia/chat", "GET", {}],
      ["importacao/[entidade]/exportar", "GET", { entidade: "clientes" }],
    ] as const) expect([rota, metodo, (await chamarRota(rota, metodo, metodo === "GET" ? undefined : {}, params)).status]).toEqual([rota, metodo, 403]);
  });

  it("sino e push: o aviso da OS de outro vendedor não chega a quem só vê os próprios", async () => {
    const { contarAtividadesEsquecidas } = await import("@/lib/execucao/andamento-server");
    const { filtroOrdens } = await import("@/lib/escopo/proprios");
    const ontem = new Date(Date.now() - 48 * 3600_000);
    await p.atividadeOs.updateMany({ data: { status: "EM_ANDAMENTO", iniciadaEm: ontem } });
    const quem = { id: "uV1", role: "GERENTE", permissoes: PROPRIOS, empresaId: "e1" };
    expect(JSON.stringify(await contarAtividadesEsquecidas("e1", new Date()))).toContain("2");
    expect(JSON.stringify(await contarAtividadesEsquecidas("e1", new Date(), filtroOrdens(quem)))).not.toContain("2");

    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ||= "x"; process.env.VAPID_PUBLIC_KEY ||= "x"; process.env.VAPID_PRIVATE_KEY ||= "x"; process.env.VAPID_SUBJECT ||= "mailto:teste@clima.ficticio";
    const { enviarPush } = await import("@/lib/push/servidor");
    for (const u of ["uV1", "uV2", "uAdmin"]) await p.pushSubscription.create({ data: { userId: u, endpoint: `https://push.exemplo/${u}`, p256dh: "a", auth: "b" } });
    const { notificarSolicitacaoPortal } = await import("@/lib/push/eventos");
    const r = await notificarSolicitacaoPortal("e1", "osV2");
    // uOs vê todas as OS: sem aparelho, recebe só no sino (0 aparelhos)
    expect(r?.enviados.map((e) => e.usuarioId).sort()).toEqual(["uAdmin", "uOs", "uV2"]);
    expect(r?.enviados.find((e) => e.usuarioId === "uOs")?.aparelhos).toBe(0);
    expect(await p.pushEnvio.count({ where: { usuarioId: "uV1" } })).toBe(0);
    // Módulo desligado: o aviso que abriria a tela dele não sai
    await desligar(p, "e1", "estoque");
    const s = await enviarPush({ empresaId: "e1", tipo: "ESTOQUE_NEGATIVO", alcance: "escritorio", usuarios: ["uAdmin"], chave: "x", mensagem: { titulo: "t", corpo: "c", url: "/estoque", tag: "t" } });
    expect(s.enviados).toEqual([]);
    await ligar(p, "e1", "estoque");
  });
});
