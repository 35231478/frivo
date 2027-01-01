/**
 * Relatório do jeito do cliente, de ponta a ponta (PostgreSQL real): os modelos pela rota de Configurações, a escolha no
 * cliente e no tipo de OS, a página (HTML) e o PDF com o mesmo conteúdo, e o relatório emitido que não muda.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/frivo_teste npx vitest run tests/unit/relatorio-modelos-empresa-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { createElement } from "react";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { CONFIG_RELATORIO_PADRAO } from "@/lib/relatorio-os/config";
import { dataUrl, PNG, textoDoPdf } from "./pmoc-pdf-util";

const sessao = vi.hoisted(() => ({ atual: null as unknown }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_relmod_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const ITENS = { fotos: true, checklist: true, leituras: true, materiais: true, assinatura: true };
const dia = (h: number) => new Date(Date.UTC(2026, 11, 19, h));

describe.skipIf(!URL_PG)("Modelos de relatório da empresa (PostgreSQL real)", () => {
  let prisma: any;
  const entrar = (e: string, permissoes = permissoesTotais()) => { sessao.atual = { user: { id: `u${e}`, empresaId: e, name: "Ana", role: "USER", permissoes, perfilNome: "Teste" } }; };
  async function rota(modulo: () => Promise<any>, metodo: string, corpo?: unknown, id?: string) {
    const m = await modulo();
    const r = await m[metodo](new NextRequest("http://localhost/api/x", { method: metodo, ...(corpo !== undefined && { body: JSON.stringify(corpo) }) }), { params: Promise.resolve({ id }) });
    return { status: r.status as number, json: await r.json() };
  }
  const lista = () => import("@/app/api/configuracoes/modelos-relatorio/route");
  const um = () => import("@/app/api/configuracoes/modelos-relatorio/[id]/route");
  const config = () => import("@/app/api/configuracoes/impressao-os/route");
  const cliente = () => import("@/app/api/clientes/[id]/route");
  const criar = async (nome: string, itens: Partial<typeof ITENS> = {}) => (await rota(lista, "POST", { nome, ...ITENS, ...itens })).json.id as string;
  const salvarConfig = (extra: Record<string, unknown> = {}) => rota(config, "PUT", { ...CONFIG_RELATORIO_PADRAO, ...extra });

  /** Uma OS concluída, com foto, checklist, leitura, material e assinatura; o relatório nasce pela função de sempre */
  let n = 0;
  async function osConcluida(tipoOsId = "tp1") {
    const i = ++n, os = `os${i}`, a = `a${i}`;
    await prisma.ordemServico.create({ data: { id: os, empresaId: "e1", numero: `OS-${1300 + i}`, clienteId: "c1", unidadeId: "un1", tipoOsId, criadoPorId: "ue1", descricao: "Preventiva", status: "CONCLUIDA" } });
    await prisma.atividadeOs.create({ data: { id: a, empresaId: "e1", ordemServicoId: os, titulo: "Visita mensal", tipoOsId, tecnicoId: "t1", status: "CONCLUIDA", criadoEm: dia(11), iniciadaEm: dia(12), concluidaEm: dia(14) } });
    // dois equipamentos: o item igual nos dois sai uma vez no resumo do PDF ("Em todos os 2")
    await prisma.atividadeEquipamento.createMany({ data: ["q1", "q2"].map((equipamentoId) => ({ atividadeId: a, equipamentoId, feito: true, feitoEm: dia(13) })) });
    const base = { empresaId: "e1", atividadeId: a, equipamentoId: "q1" };
    await prisma.checklistResposta.createMany({ data: [
      { ...base, itemId: "i1", textoItem: "Dreno desobstruído", status: "ATENCAO" },
      { ...base, itemId: "i2", textoItem: "Corrente do compressor", valor: 5.4, unidade: "A" },
      ...["q1", "q2"].map((equipamentoId) => ({ ...base, equipamentoId, itemId: "i3", textoItem: "Isolamento térmico", status: "OK" })),
    ] });
    await prisma.fotoAtendimento.create({ data: { ...base, url: dataUrl(PNG, "image/png"), momento: "DEPOIS", legenda: "Filtro limpo" } });
    await prisma.atividadeMaterial.create({ data: { empresaId: "e1", ordemServicoId: os, atividadeId: a, descricao: "Gás R-410A", unidade: "kg", quantidade: 1.5, clientId: `m${i}` } });
    await prisma.osAceite.create({ data: { empresaId: "e1", ordemServicoId: os, token: `tk${i}`, situacao: "CONFIRMADO", metodo: "LOCAL", nome: "Carla Souza", assinatura: dataUrl(PNG, "image/png"), confirmadoEm: dia(15) } });
    const { gerarRelatoriosDaOs } = await import("@/lib/relatorio-server");
    await gerarRelatoriosDaOs(os, "e1");
    return os;
  }
  const token = async (os: string) => (await prisma.relatorioOs.findFirst({ where: { ordemServicoId: os, escopo: "GERAL" } })).tokenPublico as string;
  /** O que aparece, na página e no PDF: os dois têm de dizer o mesmo */
  async function oQueSai(os: string) {
    const [{ relatorioPorToken }, { RelatorioOsDocumento }, { renderToStaticMarkup }, rotaPdf] = await Promise.all([
      import("@/lib/relatorio-os/dados"), import("@/components/relatorio/relatorio-os-documento"), import("react-dom/server"), import("@/app/(publico)/relatorio/os/[token]/pdf/route"),
    ]);
    const t = await token(os), r = (await relatorioPorToken(t))!;
    const html = renderToStaticMarkup(createElement(RelatorioOsDocumento, { dados: r.dados, config: r.config }));
    const resposta = await rotaPdf.GET(new NextRequest(`http://localhost/relatorio/os/${t}/pdf`), { params: Promise.resolve({ token: t }) });
    const pdf = await textoDoPdf(new Uint8Array(await resposta.arrayBuffer()));
    // O checklist só no bloco do equipamento: o resumo do topo segue dizendo o que ficou em atenção
    const blocos = html.slice(html.indexOf('data-secao="atividades"'));
    const pagina = {
      fotos: blocos.includes("Filtro limpo"), checklist: blocos.includes("Dreno desobstruído"), leituras: blocos.includes("Corrente do compressor"),
      materiais: blocos.includes("Gás R-410A"), assinatura: html.includes("data-aceite-relatorio-assinatura"),
    };
    const noPdf = { fotos: pdf.includes("Filtro limpo"), checklist: pdf.includes("Isolamento térmico"), leituras: pdf.includes("Corrente do compressor"), materiais: pdf.includes("Gás R-410A") };
    return { pagina, noPdf, html, pdf };
  }

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    for (const [i, e] of [["1", "e1"], ["2", "e2"]]) {
      await prisma.empresa.create({ data: { id: e, nome: `Clima ${e}`, cnpj: `12.345.678/000${i}-90`, email: `${e}@x.com` } });
      await prisma.configuracao.create({ data: { empresaId: e } });
      await prisma.usuario.create({ data: { id: `u${e}`, empresaId: e, nome: "Ana", email: `ana@${e}.com`, senha: "x" } });
    }
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "Rafael Moura", cpf: "1", telefone: "1", email: "rafael@x.com" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Colégio Exemplo", tipoPessoa: "JURIDICA" } });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Bloco A" } });
    await prisma.equipamento.create({ data: { id: "q1", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "Daikin", modelo: "FTXS", nome: "Split sala 1" } });
    await prisma.equipamento.create({ data: { id: "q2", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "Daikin", modelo: "FTXS", nome: "Split sala 2" } });
    await prisma.tipoOs.createMany({ data: [{ id: "tp1", empresaId: "e1", nome: "Preventiva" }, { id: "tp2", empresaId: "e1", nome: "Corretiva" }] });
    const te = await prisma.tipoEquipamentoCustom.create({ data: { empresaId: "e1", nome: "Split" } });
    await prisma.checklistTipoItem.createMany({ data: [{ id: "i1", empresaId: "e1", tipoEquipamentoId: te.id, texto: "Dreno desobstruído", ordem: 1 }, { id: "i2", empresaId: "e1", tipoEquipamentoId: te.id, texto: "Corrente do compressor", ordem: 2 }, { id: "i3", empresaId: "e1", tipoEquipamentoId: te.id, texto: "Isolamento térmico", ordem: 3 }] });
    entrar("e1");
  }, 120_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`]);
  });

  it("sem modelo: o padrão da empresa, com os materiais também na página", async () => {
    const r = await oQueSai(await osConcluida());
    expect(r.pagina).toEqual(ITENS);
    expect(r.noPdf).toEqual({ fotos: true, checklist: true, leituras: true, materiais: true });
  });

  it("cadastro: nome repetido e modelo vazio recusados; outra empresa não lê nem muda; quem não gerencia não cria", async () => {
    const id = await criar("Só o básico");
    expect((await rota(lista, "POST", { nome: "só o BÁSICO", ...ITENS })).status).toBe(409);
    expect((await rota(lista, "POST", { nome: "Vazio", ...Object.fromEntries(Object.keys(ITENS).map((k) => [k, false])) })).status).toBe(400);
    entrar("e2");
    expect((await rota(lista, "GET")).json.modelos).toEqual([]);
    expect((await rota(um, "PUT", { nome: "X", ...ITENS }, id)).status).toBe(404);
    expect((await rota(um, "DELETE", undefined, id)).status).toBe(404);
    entrar("e1", {} as never);
    expect((await rota(lista, "POST", { nome: "Outro", ...ITENS })).status).toBe(403);
    entrar("e1");
    expect((await rota(um, "DELETE", undefined, id)).status).toBe(200);
  });

  it("a ordem: cliente, tipo de OS, padrão; a página e o PDF dizem o mesmo", async () => {
    const doTipo = await criar("Sem fotos", { fotos: false }), doCliente = await criar("Enxuto", { checklist: false, materiais: false, assinatura: false });
    expect((await salvarConfig({ modelosEmpresaPorTipo: { tp1: doTipo, tp2: null } })).status).toBe(200);
    const pelo = await oQueSai(await osConcluida());
    expect(pelo.pagina).toEqual({ ...ITENS, fotos: false });
    expect(pelo.noPdf).toEqual({ fotos: false, checklist: true, leituras: true, materiais: true });
    expect((await oQueSai(await osConcluida("tp2"))).pagina).toEqual(ITENS);

    const r = await rota(cliente, "PUT", { nome: "Colégio Exemplo", tipoPessoa: "JURIDICA", relatorioModeloId: doCliente }, "c1");
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    const deste = await oQueSai(await osConcluida());
    expect(deste.pagina).toEqual({ fotos: true, checklist: false, leituras: true, materiais: false, assinatura: false });
    expect(deste.noPdf).toEqual({ fotos: true, checklist: false, leituras: true, materiais: false });
    // sem o checklist, o equipamento em atenção continua em atenção, e quem confirmou o serviço continua no relatório
    expect(deste.html).toContain("Atenção");
    expect(deste.html).toContain("Carla Souza");
    // o histórico do cliente guarda o nome do modelo
    const h = await prisma.clienteAlteracao.findFirst({ where: { clienteId: "c1" }, orderBy: { criadoEm: "desc" } });
    expect(h.alteracoes).toContainEqual({ campo: "relatorioModelo", rotulo: "Modelo de relatório", de: null, para: "Enxuto" });
    // a edição sem o campo não mexe; a lista conta o uso
    expect((await rota(cliente, "PUT", { nome: "Colégio Exemplo", tipoPessoa: "JURIDICA" }, "c1")).status).toBe(200);
    expect((await rota(lista, "GET")).json.modelos.find((m: any) => m.id === doCliente).uso).toEqual({ clientes: 1, tiposOs: 0 });
  });

  it("modelo de outra empresa: recusado no cliente e no tipo de OS", async () => {
    entrar("e2");
    const alheio = await criar("Da outra");
    entrar("e1");
    expect((await rota(cliente, "PUT", { nome: "Colégio Exemplo", tipoPessoa: "JURIDICA", relatorioModeloId: alheio }, "c1")).status).toBe(400);
    expect((await salvarConfig({ modelosEmpresaPorTipo: { tp1: alheio } })).status).toBe(400);
  });

  it("o relatório emitido não muda: nem com o modelo editado, trocado ou excluído, nem com outra configuração", async () => {
    const id = (await prisma.cliente.findUnique({ where: { id: "c1" } })).relatorioModeloId as string;
    const os = await osConcluida(), antes = await oQueSai(os);
    const { pedidoDoPdfDaOs } = await import("@/lib/relatorio-os/pdf-os-server");
    const versao = async () => { const p = await pedidoDoPdfDaOs(await token(os), null); return p.tipo === "ok" ? p.geracao.versao : p.tipo; };
    const v = await versao();
    expect((await rota(um, "PUT", { nome: "Enxuto", ...ITENS, leituras: false }, id)).status).toBe(200);
    const desligada = { ativo: false, cliente: false };
    expect((await salvarConfig({ clienteLocal: desligada, equipe: desligada, fotos: desligada, modelosPorTipo: { tp1: "VISTORIA" }, fotosPorTipo: { tp1: 2 } })).status).toBe(200);
    expect((await oQueSai(os)).html).toBe(antes.html);
    expect(await versao()).toBe(v);
    // o próximo já sai com o modelo e a configuração novos
    const novo = await oQueSai(await osConcluida());
    expect(novo.pagina).toMatchObject({ leituras: false, checklist: true, fotos: true });
    expect(novo.html).not.toContain('data-secao="clienteLocal"');
    // excluir o modelo solta o cliente e não mexe no emitido
    expect((await rota(um, "DELETE", undefined, id)).status).toBe(200);
    expect((await prisma.cliente.findUnique({ where: { id: "c1" } })).relatorioModeloId).toBeNull();
    expect((await oQueSai(os)).html).toBe(antes.html);
  });

  it("relatório de antes dos modelos: segue a configuração até a empresa trocar; aí guarda a que valia", async () => {
    const { Prisma } = await import("@prisma/client");
    await salvarConfig({ modelosPorTipo: { tp1: null }, fotosPorTipo: { tp1: null }, modelosEmpresaPorTipo: { tp1: null } });
    const os = await osConcluida();
    await prisma.relatorioOs.updateMany({ where: { ordemServicoId: os }, data: { modeloAplicado: Prisma.DbNull } });
    const antes = await oQueSai(os);
    expect(antes.pagina).toMatchObject({ materiais: false, checklist: true }); // a página dele não mostrava os materiais, e segue assim
    await salvarConfig({ clienteLocal: { ativo: false, cliente: false } });
    expect((await prisma.relatorioOs.findFirst({ where: { ordemServicoId: os } })).modeloAplicado).toMatchObject({ modelo: null, materiais: false });
    expect((await oQueSai(os)).html).toBe(antes.html);
  });

  it("antes de emitir, a OS mostra o modelo que vale agora", async () => {
    const id = await criar("Só fotos", { checklist: false, leituras: false, materiais: false, assinatura: false });
    await prisma.cliente.update({ where: { id: "c1" }, data: { relatorioModeloId: id } });
    await prisma.ordemServico.create({ data: { id: "osx", empresaId: "e1", numero: "OS-1999", clienteId: "c1", criadoPorId: "ue1", descricao: "Aberta", status: "ABERTA" } });
    const { configDaOs } = await import("@/lib/relatorio-os/modelo-server");
    expect((await configDaOs("osx", "e1")).modelo?.nome).toBe("Só fotos");
    // registrado e com o cliente trocado antes de qualquer visita: passa ao modelo do novo cliente
    await prisma.cliente.create({ data: { id: "c2", empresaId: "e1", nome: "Padaria Exemplo" } });
    const { refazerModeloDaOs, aplicadoParaNovo } = await import("@/lib/relatorio-os/modelo-server");
    await prisma.relatorioOs.create({ data: { empresaId: "e1", ordemServicoId: "osx", numero: "REL-X", mesReferencia: 12, anoReferencia: 2026, tokenPublico: "tkx", modeloAplicado: await aplicadoParaNovo("osx", "e1", prisma) } });
    await prisma.ordemServico.update({ where: { id: "osx" }, data: { clienteId: "c2" } });
    expect((await configDaOs("osx", "e1")).modelo?.nome).toBe("Só fotos");
    await refazerModeloDaOs("osx", "e1", prisma);
    expect((await configDaOs("osx", "e1")).modelo).toBeNull();
  });
});
