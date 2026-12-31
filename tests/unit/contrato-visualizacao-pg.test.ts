/**
 * Anotações 02/12 — a VISUALIZAÇÃO do contrato (/contratos/[id]), com PostgreSQL real e a página de verdade:
 *  - quem vê: Contratos › visualizar (ou editar); sem as duas, /sem-permissao; o contrato de outra empresa = 404;
 *  - as seções: dados, valores, vigência, renovação e alertas, reajuste; escopo, prazo, locais e os equipamentos
 *    deles (link para a ficha); faturamento (regra) e cobranças; RT, ART (link para /arts?art=) e documentos
 *    (só ver/baixar); histórico (reajustes, status e a nota dos aditivos);
 *  - "Editar" e o menu de status só com Contratos › editar; "Cancelado" só com Contratos › excluir;
 *  - as cobranças (valores do financeiro) só para quem vê o financeiro — sem ele, nem saem do servidor;
 *  - os equipamentos só para quem vê equipamentos (sem: só a contagem por local);
 *  - /contratos/[id]/editar: quem só visualiza vai para a visualização; quem não vê contratos, para /sem-permissao.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/contrato-visualizacao-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_ct_visualizar_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/navigation", () => ({
  redirect: (u: string) => { throw new Error(`redirect ${u}`); },
  notFound: () => { throw new Error("404"); },
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {}, back: () => {} }),
  usePathname: () => "/contratos/ct1",
  useSearchParams: () => new URLSearchParams(),
}));

const logar = (permissoes: Permissoes, empresaId = "e1") => {
  sessao.atual = { user: { id: "uA", name: "Ana", email: "ana@x.com", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
const SO_VER = () => montarPermissoes({ contratos: ["visualizar"], clientes: ["visualizar"] });

vi.setConfig({ testTimeout: 90_000 });

describe.skipIf(!URL_PG)("Visualização do contrato (PostgreSQL real)", () => {
  let prisma: any;

  async function elementoDaPagina(id = "ct1", aba?: string): Promise<any> {
    const { default: Pagina } = await import("@/app/(dashboard)/contratos/[id]/page");
    return Pagina({ params: Promise.resolve({ id }), searchParams: Promise.resolve(aba ? { aba } : {}) });
  }
  async function abrir(id = "ct1", aba?: string) {
    const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
    const el = await elementoDaPagina(id, aba);
    const u = sessao.atual.user;
    return renderToStaticMarkup(createElement(PermissoesProvider, { role: u.role, permissoes: u.permissoes, children: el }));
  }
  async function erroDe(fn: () => Promise<unknown>) {
    try { await fn(); return "sem erro"; } catch (e) { return (e as Error).message; }
  }

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Fictícia", cnpj: "12345678000190", email: "e1@x.com" },
      { id: "e2", nome: "Outra Fictícia", cnpj: "98765432000110", email: "e2@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x" },
      { id: "uB", empresaId: "e2", nome: "Beto", email: "beto@x.com", senha: "x" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Hotel Exemplo Ltda", nomeFantasia: "Hotel Exemplo", cpfCnpj: "11222333000181" },
      { id: "c2", empresaId: "e2", nome: "Padaria Teste", cpfCnpj: "11222333000181" },
    ] });
    await prisma.unidade.createMany({ data: [
      { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Bloco A", logradouro: "Rua das Flores", numero: "10", cidade: "Cidade Teste", estado: "MG" },
      { id: "un2", empresaId: "e2", clienteId: "c2", nome: "Loja", cidade: "Outra" },
    ] });
    await prisma.equipamento.createMany({ data: [
      { id: "eq1", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "MarcaX", modelo: "M12", nome: "Split da recepção", patrimonio: "TAG-01", capacidade: "12000", setor: "Térreo" },
      { id: "eq2", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "MarcaX", modelo: "M18", nome: "Split da sala 2" },
      { id: "eq3", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "MarcaX", modelo: "M9", nome: "Inativo", ativo: false },
    ] });
    await prisma.contrato.create({ data: {
      id: "ct1", empresaId: "e1", clienteId: "c1", numero: "CT-77", tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", periodicidade: "MENSAL",
      valorMensal: 1500, valorTotal: 18000, dataInicio: new Date("2026-01-10T12:00:00Z"), dataFim: new Date("2027-01-10T12:00:00Z"),
      descricaoServicos: "Manutenção preventiva mensal dos splits.", observacoes: "Cláusula fictícia de teste.",
      diaFaturamento: 5, tipoVencimento: "DIAS_APOS_FATURAMENTO", diasAposVencimento: 10, faturamentoAutomatico: true, aprovacaoAutomatica: true,
      reajusteAtivo: true, reajusteIndice: "PERCENTUAL_FIXO", reajustePercentual: 5, renovacaoAutomatica: true, renovacaoMeses: 12, alertaDias: 45,
      artNumero: "ART-999",
      unidades: { create: [{ unidadeId: "un1" }] },
      prazosAtendimento: { create: [{ empresaId: "e1", prioridade: "NORMAL", comparecerHoras: 24, resolverHoras: 72, soHorarioComercial: false }] },
    } });
    await prisma.contrato.create({ data: { id: "ct2", empresaId: "e2", clienteId: "c2", numero: "CT-77", tipo: "MANUTENCAO_PREVENTIVA", dataInicio: new Date("2026-01-10T12:00:00Z") } });
    await prisma.anexoContrato.create({ data: { id: "an1", empresaId: "e1", contratoId: "ct1", nome: "contrato-assinado.pdf", tipo: "application/pdf", tamanho: 1000, conteudo: "", categoria: "ASSINADO" } });
    await prisma.reajusteContrato.create({ data: { id: "rj1", empresaId: "e1", contratoId: "ct1", indice: "PERCENTUAL_FIXO", percentual: 5, valorAnterior: 1428.57, valorNovo: 1500, anoReferencia: 2025, usuarioId: "uA" } });
    await prisma.contratoHistoricoStatus.create({ data: { id: "h1", empresaId: "e1", contratoId: "ct1", statusAnterior: "SUSPENSO", statusNovo: "ATIVO", motivo: "Retomado", usuarioId: "uA" } });
    await prisma.art.create({ data: { id: "art1", empresaId: "e1", clienteId: "c1", numero: "ART-2026-1", termino: new Date("2027-06-30T00:00:00Z"), itens: { create: [{ id: "ai1", empresaId: "e1", contratoId: "ct1" }] } } });
    await prisma.contaReceber.createMany({ data: [
      { id: "cr1", empresaId: "e1", clienteId: "c1", contratoId: "ct1", numero: "CR-0001", descricao: "Mensalidade", valor: 1500, status: "RECEBIDO", valorRecebido: 1500, dataVencimento: new Date("2026-10-15T12:00:00Z"), refAno: 2026, refMes: 10 },
      { id: "cr2", empresaId: "e1", clienteId: "c1", contratoId: "ct1", numero: "CR-0002", descricao: "Mensalidade", valor: 1500, status: "PREVISTO", dataVencimento: new Date("2027-01-15T12:00:00Z"), refAno: 2026, refMes: 12 },
      { id: "cr3", empresaId: "e1", clienteId: "c1", contratoId: "ct1", numero: "CR-0003", descricao: "Cancelada", valor: 999, status: "CANCELADO", dataVencimento: new Date("2026-09-15T12:00:00Z") },
    ] });
    // Item 5: o plano ligado ao contrato gerou duas visitas (a OS do plano sem o contratoId, como acontece) e um chamado do
    // contrato fora do plano estourou o prazo de comparecer; a OS da outra empresa e a do outro contrato não entram
    await prisma.usuario.create({ data: { id: "uC", empresaId: "e1", nome: "Caio", email: "caio@x.com", senha: "x" } });
    await prisma.tipoOs.create({ data: { id: "to1", empresaId: "e1", nome: "Preventiva mensal" } });
    await prisma.pmoc.create({ data: { id: "pm1", empresaId: "e1", clienteId: "c1", unidadeId: "un1", contratoId: "ct1", nome: "PMOC Hotel", dataInicio: new Date("2026-01-10"), dataExpiracao: new Date("2027-01-10") } });
    await prisma.pmocCronograma.create({ data: { id: "pc1", pmocId: "pm1", tipoOsId: "to1", dataInicio: new Date("2026-01-10"), diaExecucao: 10 } });
    const os = (id: string, o: Record<string, unknown>) => ({ id, empresaId: "e1", clienteId: "c1", numero: id.toUpperCase(), descricao: `Serviço ${id}`, criadoPorId: "uA", ...o });
    await prisma.ordemServico.createMany({ data: [
      os("os1", { status: "CONCLUIDA", tipoOsId: "to1", unidadeId: "un1", origem: "RECORRENTE", previsaoConclusao: new Date("2026-11-10T12:00:00Z") }),
      os("os2", { status: "AGENDADA", tipoOsId: "to1", unidadeId: "un1", origem: "RECORRENTE", previsaoConclusao: new Date("2026-12-10T12:00:00Z") }),
      os("os3", { status: "ABERTA", contratoId: "ct1", origem: "PORTAL_CLIENTE", criadoPorId: "uC", chamadoAbertoEm: new Date("2026-12-01T12:00:00Z"),
        atendimentoComparecerAte: new Date("2026-12-02T12:00:00Z"), atendimentoResolverAte: new Date("2026-12-04T12:00:00Z") }),
      os("os5", { status: "CANCELADA", contratoId: "ct1" }),
      { id: "os4", empresaId: "e2", clienteId: "c2", numero: "OS4", descricao: "Da outra empresa", criadoPorId: "uB", contratoId: "ct2" },
    ] });
    await prisma.pmocExecucao.createMany({ data: [
      { id: "ex1", pmocId: "pm1", cronogramaId: "pc1", equipamentoId: "eq1", periodo: "2026-11", dataPrevista: new Date("2026-11-10T12:00:00Z"), ordemServicoId: "os1" },
      { id: "ex2", pmocId: "pm1", cronogramaId: "pc1", equipamentoId: "eq1", periodo: "2026-12", dataPrevista: new Date("2026-12-10T12:00:00Z"), ordemServicoId: "os2" },
    ] });
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("todas as seções saem do servidor; Editar e o menu de status com Contratos › editar", async () => {
    logar(permissoesTotais());
    const h = await abrir();
    expect(h).toContain('data-visualizacao-contrato="ct1"');
    expect(h).toContain("Contrato CT-77");
    for (const aba of ["contrato", "escopo", "faturamento", "planos", "rt", "historico"]) expect(h, aba).toContain(`data-secao="${aba}"`);
    for (const s of ["dados", "pagamento", "vigencia", "regra-faturamento", "rt"]) expect(h, s).toContain(`data-secao-contrato="${s}"`);
    // D15: renovação e alertas ainda sem rotina ficam fora da ficha (o dado gravado continua no banco)
    expect(h).not.toContain('data-secao-contrato="renovacao"');
    // dados, vigência e reajuste
    expect(h).toContain("Hotel Exemplo");
    expect(h).toMatch(/R\$\s?1\.500,00/);
    expect(h).toContain("10/01/2026");
    expect(h).not.toContain("Sim, por 12 meses");
    expect(h).not.toContain("45 dias antes");
    expect(h).toContain("data-proximo-reajuste");
    expect(h).toContain("Cláusula fictícia de teste.");
    // escopo, prazo, locais e equipamentos (só os ativos; link para a ficha)
    expect(h).toContain("Manutenção preventiva mensal dos splits.");
    expect(h).toContain("comparecer em 24 h · resolver em 72 h");
    expect(h).toContain('data-local-contrato="un1"');
    expect(h).toContain('data-total-equipamentos="2"');
    expect(h).toContain('href="/equipamentos/eq1"');
    expect(h).toContain("TAG-01 · Split da recepção");
    expect(h).not.toContain("/equipamentos/eq3");
    // faturamento e cobranças (próximas e últimas; a cancelada não aparece)
    expect(h).toContain("Dia 5");
    expect(h).toContain("Ligado (fatura, aprovação)");
    expect(h).toContain("data-cobrancas-proximas");
    expect(h).toContain('data-conta-vinculada="cr2"');
    expect(h).toContain('data-conta-vinculada="cr1"');
    expect(h).not.toContain('data-conta-vinculada="cr3"');
    expect(h).toContain('data-abrir-conta="cr2"');
    // ART do cadastro, documentos (só ver/baixar), histórico
    expect(h).toContain('href="/arts?art=art1"');
    expect(h).toContain("ART ART-2026-1");
    // Anotação do Edione (PR 4): trocar a ART é na edição do contrato, na aba do RT
    expect(h).toContain('href="/contratos/ct1/editar?aba=rt"');
    expect(h).toContain("Trocar a ART");
    expect(h).toContain('data-anexo-contrato="an1"');
    expect(h).toContain('data-ver-anexo="an1"');
    expect(h).not.toContain("Outros anexos");
    expect(h).toContain('data-reajuste-historico="APLICADO"');
    expect(h).toContain("Retomado");
    expect(h).toContain("data-nota-aditivos");
    // ações: a situação na página; o rodapé preso (Outras ações, Editar, Renovar) monta no navegador
    expect(h).toContain("data-mudar-status-contrato");
    expect(h).toContain("data-tela-cheia");
    expect((await elementoDaPagina()).props.podeEditar).toBe(true);
  });

  it("os itens logo depois da recorrência, com reajuste e multa embaixo; o detalhe igual ao serviço não se repete e a coluna (R$) não traz R$", async () => {
    const [{ ItensDaVisualizacao }, h] = await Promise.all([import("@/components/contratos/contrato-visualizacao"), abrir()]);
    const lugar = (s: string) => { const i = h.indexOf(s); expect(i, s).toBeGreaterThan(0); return i; };
    const ordem = [">Informações da venda<", ">Configurações de recorrência<", ">Itens da venda<", ">Reajuste anual<", ">Multa de rescisão<"].map((s) => lugar(s.slice(1, -1)));
    expect(ordem).toEqual([...ordem].sort((a, b) => a - b));
    const itens = [
      { id: "i1", servicoId: "s1", descricao: "Higienização de split", quantidade: 3, valorUnitario: 189.9, servico: { id: "s1", nome: "Higienização de split", codigo: null } },
      { id: "i2", servicoId: "s2", descricao: "Visita com relatório", quantidade: 1, valorUnitario: 1000, servico: { id: "s2", nome: "Visita técnica", codigo: null } },
    ];
    const caixa = renderToStaticMarkup(createElement(ItensDaVisualizacao as any, { c: { id: "x", valorMensal: 1569.7, itens, descontoTipo: null, desconto: null } }));
    const linhas = caixa.match(/<tr[^>]*data-item-contrato[\s\S]*?<\/tr>/g)!.map((l) => l.replace(/<[^>]+>/g, "|").replace(/\|+/g, "|"));
    expect(linhas[0]).toContain("—");
    expect(linhas[1]).toContain("Visita técnica|Visita com relatório|1");
    expect(linhas[1]).not.toContain("—");
    expect(linhas[1]).toContain("|1.000,00|R$ |1.000,00|");
  });

  it("Contratos PR3 (como no CA): \"Parcela X de N\" nas cobranças, o histórico por ano e o último reajuste", async () => {
    logar(permissoesTotais());
    const h = await abrir();
    // Vigência 10/01/2026 a 10/01/2027 = 12 cobranças mensais: outubro é a 10ª, dezembro a 12ª
    expect(h).toMatch(/data-parcela-contrato="true">Parcela 10 de 12</);
    expect(h).toContain("Parcela 12 de 12<");
    // Por ano (a cancelada fica de fora): 2 cobranças, 3.000,00; recebido 1.500,00; a receber 1.500,00
    expect(h).toContain('data-ano-cobrancas="2026"');
    const ini = h.indexOf(">", h.indexOf('data-ano-cobrancas="2026"')) + 1;
    const linha = h.slice(ini, h.indexOf("</tr>", ini));
    expect(linha.replace(/<[^>]+>/g, "|").split("|").filter((x) => x.trim())).toEqual(["2026", "2", "3.000,00", "1.500,00", "1.500,00"]);
    // O último reajuste aplicado, com o de-para
    expect(h).toMatch(/Último reajuste[\s\S]*5% \(R\$\s?1\.428,57 para R\$\s?1\.500,00\)/);
  });

  it("o Valor total da vigência soma as cobranças: as que já existem pelo valor delas, as outras pelo valor de agora", async () => {
    logar(permissoesTotais());
    const total = async () => (await abrir()).replace(/&nbsp;|\u00a0/g, " ").match(/Valor total da vigência[\s\S]*?R\$ ([\d.,]+)/)?.[1];
    expect(await total()).toBe("18.000,00");
    await prisma.contrato.update({ where: { id: "ct1" }, data: { valorMensal: 1600 } });
    expect(await total()).toBe("19.000,00"); // 2 contas de 1.500,00 e 10 meses de 1.600,00
    await prisma.contaReceber.update({ where: { id: "cr2" }, data: { status: "CANCELADO" } });
    expect(await total()).toBe("17.500,00");
    await prisma.contaReceber.update({ where: { id: "cr2" }, data: { status: "PREVISTO" } });
    await prisma.contrato.update({ where: { id: "ct1" }, data: { valorMensal: 1500 } });
  });
  it("quem só visualiza: sem Editar, sem menu de status, sem cobranças (nem valores do financeiro) e sem a lista de equipamentos", async () => {
    logar(SO_VER());
    const h = await abrir();
    expect(h).toContain("Contrato CT-77");
    expect(h).not.toContain("data-escolher-art");
    expect(h).toContain('href="/arts?art=art1"'); // ver a ART continua (Clientes › Visualizar)
    expect((await elementoDaPagina()).props).toMatchObject({ podeEditar: false, renovacao: null, duplicarHref: null });
    expect(h).not.toContain("data-mudar-status-contrato");
    expect(h).toContain('data-status-contrato="ATIVO"');
    expect(h).not.toContain("data-cobrancas-contrato");
    expect(h).not.toContain("CR-0001");
    expect(h).not.toContain("CR-0002");
    // o valor do contrato é dado do contrato (o mesmo da lista de contratos)
    expect(h).toMatch(/R\$\s?1\.500,00/);
    // equipamentos: só a contagem, sem link (quem não vê equipamentos)
    expect(h).toContain('data-total-equipamentos="2"');
    expect(h).not.toContain("/equipamentos/eq1");
    // sem PMOC: a parte dos planos não aparece
    expect(h).not.toContain('data-secao="planos"');
  });

  it("financeiro sem Contas a receber (só Medições): as cobranças aparecem, sem o Abrir", async () => {
    logar(montarPermissoes({ contratos: ["visualizar"], financeiro: ["visualizar", "medicoes"] }));
    const h = await abrir();
    expect(h).toContain('data-conta-vinculada="cr2"');
    expect(h).not.toContain("data-abrir-conta");
    expect(h).toContain("data-link-faturamento-contratos");
    // sem Clientes › visualizar: o cliente e a ART não viram link
    expect(h).not.toContain('href="/clientes/c1"');
    expect(h).not.toContain('href="/arts?art=art1"');
  });

  it("menu de status com editar; Cancelado só com excluir (o menu é montado no cliente: a pílula vira botão)", async () => {
    logar(montarPermissoes({ contratos: ["visualizar", "editar"] }));
    const h = await abrir();
    expect(h).toContain("data-mudar-status-contrato");
    expect((await elementoDaPagina()).props).toMatchObject({ podeEditar: true, podeCancelar: false });
  });

  it("Item 5 (como no Field): Acompanhamento, OS do contrato (Previstas e Ocorrências), cronograma só leitura, Pausar e Duplicar", async () => {
    logar(permissoesTotais());
    const h = await abrir();
    for (const aba of ["acompanhamento", "os", "cronograma"]) expect(h, aba).toContain(`data-secao="${aba}"`);
    // as canceladas não contam; a OS do plano conta como prevista mesmo sem o contratoId
    expect(h).toContain('data-acompanhamento-previstas="1/2"');
    expect(h).toContain('data-acompanhamento-ocorrencias="0/1"');
    expect(h).toContain('data-acompanhamento-prazos="0/0/1/0/0"');
    expect(h).toMatch(/data-acompanhamento-progresso="\d+"/);
    const previstas = h.slice(h.indexOf("data-os-previstas"), h.indexOf("data-os-ocorrencias"));
    const ocorrencias = h.slice(h.indexOf("data-os-ocorrencias"));
    expect(previstas).toContain('data-os-contrato="os1"');
    expect(previstas).toContain('data-os-contrato="os2"');
    expect(previstas).not.toContain('data-os-contrato="os3"');
    expect(ocorrencias).toContain('data-os-contrato="os3"');
    expect(ocorrencias).toContain("Violado");
    expect(h).toContain('href="/ordens/os3"');
    expect(h).not.toContain('data-os-contrato="os4"');
    // o cronograma é o do plano, só leitura, com o link para editar no plano
    expect(h).toContain('data-cronograma-plano="pm1"');
    expect(h).toContain('href="/pmoc/pm1?aba=cronograma"');
    expect(h).not.toContain("data-novo-item");
    // ações do cabeçalho
    expect(h).toContain("data-pausar-contrato");
    // Duplicar, Encerrar e Atualizar ficam em Outras ações (23/12, como no Conta Azul), no rodapé
    expect((await elementoDaPagina()).props.duplicarHref).toBe("/contratos/novo?duplicar=ct1");
  });

  it("Item 5: sem ver OS, sem Acompanhamento e sem OS do contrato; \"Ver só os próprios\" vale nas OS do contrato; só ver: sem Pausar e sem Duplicar", async () => {
    logar(SO_VER());
    let h = await abrir();
    expect(h).not.toContain('data-secao="acompanhamento"');
    expect(h).not.toContain('data-secao="os"');
    expect(h).not.toContain("data-pausar-contrato");
    logar(montarPermissoes({ contratos: ["visualizar"], ordens: ["visualizar", "verSoProprios"] }));
    h = await abrir();
    expect(h).toContain('data-os-contrato="os1"');
    expect(h).not.toContain('data-os-contrato="os3"');
    expect(h).toContain('data-acompanhamento-ocorrencias="0/0"');
  });

  it("Item 5: o Duplicar abre o Novo contrato preenchido com este (sem número nem datas); de outra empresa, vazio", async () => {
    const { default: Novo } = await import("@/app/(dashboard)/contratos/novo/page");
    const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
    const render = async (duplicar: string) => {
      const el = await Novo({ searchParams: Promise.resolve({ duplicar }) });
      const u = sessao.atual.user;
      return renderToStaticMarkup(createElement(PermissoesProvider, { role: u.role, permissoes: u.permissoes, children: el }));
    };
    logar(permissoesTotais());
    const h = await render("ct1");
    expect(h).toContain('data-contrato-duplicado="ct1"');
    // o que sai já no servidor: o item (o valor do contrato de origem) e o prazo de resolver (72 h) vieram do modelo
    expect(h).toContain('value="1.500,00"');
    expect(h).toContain('value="72"');
    expect(h).not.toMatch(/value="CT-77"/);
    expect(h).not.toMatch(/value="2026-01-10"/);
    logar(permissoesTotais(), "e2");
    expect(await render("ct1")).not.toContain("data-contrato-duplicado");
  });

  it("?aba=planos abre com o Atendimento aberto e rola até os planos; sem ele, o Atendimento vem recolhido", async () => {
    logar(permissoesTotais());
    const h = await abrir("ct1", "planos");
    const atendimento = (x: string) => x.match(/<details[^>]*data-bloco-recolhido="atendimento"[^>]*>/)![0];
    expect(atendimento(h)).toContain('open=""');
    expect(atendimento(await abrir())).not.toContain("open");
  });

  it("a ART encerrada deixa de ser a atual: fica como a anterior, fora do resumo; reaberta, volta", async () => {
    logar(permissoesTotais());
    await prisma.art.update({ where: { id: "art1" }, data: { encerradaEm: new Date("2026-12-01T15:00:00Z") } });
    await prisma.contrato.update({ where: { id: "ct1" }, data: { artNumero: "ART-2026-1" } }); // a cópia que o contrato guarda
    try {
      const h = await abrir();
      expect(h).not.toContain('data-art-contrato=');
      expect(h).not.toContain("data-art-legado");
      expect(h).toContain("Nenhuma ART atual neste contrato.");
      expect(h).toMatch(/data-art-anterior="art1"/);
      expect(h.replace(/<[^>]+>/g, "").replace(/\s+/g, " ")).toMatch(/Anterior: ART ?2026-1, encerrada em 01\/12\/2026/);
    } finally {
      await prisma.art.update({ where: { id: "art1" }, data: { encerradaEm: null } });
      await prisma.contrato.update({ where: { id: "ct1" }, data: { artNumero: "ART-999" } });
    }
    expect(await abrir()).toMatch(/data-art-contrato="art1"/);
  });

  it("sem ART atual, a ficha sugere a do plano vigente; quem só vê não tem o botão; com ART atual, não sugere", async () => {
    const texto = (h: string) => h.replace(/<[^>]+>/g, "").replace(/\s+/g, " ");
    const hoje = new Date(), daqui = (dias: number) => new Date(Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth(), hoje.getUTCDate() + dias));
    await prisma.art.create({ data: { id: "art9", empresaId: "e1", clienteId: "c1", numero: "SP-9", termino: daqui(200) } });
    await prisma.pmoc.create({ data: { id: "pm9", empresaId: "e1", clienteId: "c1", unidadeId: "un1", contratoId: "ct1", nome: "PMOC renovado", status: "PUBLICADO", dataInicio: daqui(-5), dataExpiracao: daqui(200), artId: "art9", artNumero: "SP-9" } });
    await prisma.contrato.update({ where: { id: "ct1" }, data: { artNumero: "ART-2026-1" } });
    try {
      logar(permissoesTotais());
      expect(await abrir()).not.toContain("data-art-sugerida");
      await prisma.art.update({ where: { id: "art1" }, data: { encerradaEm: new Date() } });
      const h = await abrir();
      expect(texto(h)).toContain("ART do plano vigente: SP-9PMOC renovado, término ");
      expect(h).toContain("data-usar-art");
      logar(SO_VER());
      const so = await abrir();
      expect(so).toContain('data-art-sugerida="SP-9"');
      expect(so).not.toContain("data-usar-art");
      // Abrir a ficha não liga nada
      expect(await prisma.artItem.count({ where: { artId: "art9" } })).toBe(0);
    } finally {
      await prisma.pmoc.update({ where: { id: "pm9" }, data: { status: "RASCUNHO", contratoId: null } });
      await prisma.art.update({ where: { id: "art1" }, data: { encerradaEm: null } });
      await prisma.contrato.update({ where: { id: "ct1" }, data: { artNumero: "ART-999" } });
    }
  });

  it("multiempresa: o contrato de outra empresa é 404 (mesmo número); sem permissão de ver: /sem-permissao", async () => {
    logar(permissoesTotais());
    expect(await erroDe(() => abrir("ct2"))).toBe("404");
    logar(permissoesTotais(), "e2");
    expect(await erroDe(() => abrir("ct1"))).toBe("404");
    logar(montarPermissoes({ clientes: ["visualizar"] }));
    expect(await erroDe(() => abrir("ct1"))).toBe("redirect /sem-permissao");
  });

  it("/contratos/[id]/editar: quem só visualiza vai para a visualização; quem não vê, para /sem-permissao; outra empresa, 404", async () => {
    const { default: Editar } = await import("@/app/(dashboard)/contratos/[id]/editar/page");
    const ir = (id: string) => erroDe(() => Editar({ params: Promise.resolve({ id }) }));
    logar(SO_VER());
    expect(await ir("ct1")).toBe("redirect /contratos/ct1");
    logar(montarPermissoes({ clientes: ["visualizar"] }));
    expect(await ir("ct1")).toBe("redirect /sem-permissao");
    logar(permissoesTotais());
    expect(await ir("ct2")).toBe("404");
    expect(await ir("ct1")).toBe("sem erro");
  });
});
