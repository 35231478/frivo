/**
 * RELATÓRIOS DO OPERACIONAL: a página do servidor renderizada (a leitura do banco é a de relatorios-operacional-pg):
 *  - as abas e os botões do Field; todo número com dado é um link para a lista dele, com os filtros da tela;
 *  - Exportar e abrir a OS só com a permissão; o técnico sem o filtro Colaborador; sem Relatórios › Visualizar, a porta;
 *  - as regras puras: os pontos do gráfico, os textos, o endereço da lista e o eixo.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { montarPermissoes, permissoesTotais, PRESETS } from "@/lib/permissoes";
import { hrefAba, hrefExportar, hrefLista, lerAba, textoHorasMin, textoMedia } from "@/lib/relatorios-operacional/abas";
import { relatorioTabela, secoesAtividades, secoesColaboradores, textoPonto, tituloDaLista } from "@/lib/relatorios-operacional/tabelas";
import { lerChaveForm, maximoDaPergunta, numeroDaResposta, percentualDosPontos, pontosDoPreenchimento, type CampoRelatorio } from "@/lib/relatorios-operacional/formularios";
import { COR_SITUACAO } from "@/lib/operacao/situacao";
import { mesesDoPmoc } from "@/lib/relatorios-operacional/climatizacao";
import { horasDosTrajetos } from "@/lib/relatorios-operacional/veiculos-server";
import { eixoContagem } from "@/components/relatorios-operacional/grafico-pontos";

const est = vi.hoisted(() => ({ user: null as any, qs: "" }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => ({ user: est.user })) }));
vi.mock("@/lib/modulos/pagina", () => ({ exigirModuloNaPagina: vi.fn(async () => ({ user: est.user })) }));
vi.mock("next/navigation", () => ({
  redirect: (u: string) => { throw new Error(`redirect ${u}`); },
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/relatorios", useSearchParams: () => new URLSearchParams(est.qs),
}));
vi.mock("@/lib/relatorios-operacional/opcoes-server", () => ({
  opcoesDoRelatorio: vi.fn(async () => ({ clientes: [{ value: "c1", label: "Hospital Fictício" }], locais: [{ value: "un1", label: "Matriz" }], colaboradores: [{ value: "t1", label: "Marta Fictícia" }], tipos: [{ value: "prev", label: "Preventiva" }], vendedores: [{ value: "uV", label: "Vera Fictícia" }], contratos: [{ value: "ct1", label: "CT-0001" }], veiculos: [{ value: "v1", label: "FIC0A01" }], categorias: [{ value: "PEDAGIO", label: "Pedágio" }] })),
  nomesDoRelatorio: vi.fn(async () => ({ cliente: null, colaborador: null, tipo: null, listaColab: "Marta Fictícia", listaTipo: null })),
}));

const PAINEL = {
  cartoes: { pendentes: 2, agendadas: 5, deslocamento: 1, andamento: 2, pausadas: 0, impedidas: 1, concluidas: 1234, canceladas: 3 },
  porTipo: [{ id: "prev", nome: "Preventiva", quantas: 9 }, { id: "sem", nome: "Sem tipo", quantas: 3 }],
  concluidas: { porMes: false, pontos: [{ chave: "2026-12-22", valor: 4 }, { chave: "2026-12-23", valor: 0 }] },
  media: { porMes: false, pontos: [{ chave: "2026-12-22", valor: 4.5 }, { chave: "2026-12-23", valor: null }] },
  mediaGeral: 4.5, avaliacoes: 2,
};
const AVALIACAO = { osId: "o1", numero: "OS-0001", cliente: "Hospital Fictício", nota: 5, comentario: "Atendimento rápido.", confirmadoEm: new Date("2026-12-22T15:00:00Z"), colaboradores: ["Marta Fictícia"] };
const LINHA = { id: "t1", nome: "Marta Fictícia", foto: null, media: 4.5, avaliacoes: 2, atividades: 12, ordens: 9, horas: 58.55 };
const ZERADA = { id: "t2", nome: "Carlos Fictício", foto: null, media: null, avaliacoes: 0, atividades: 1, ordens: 1, horas: 0 };
vi.mock("@/lib/relatorios-operacional/servidor", () => ({
  painelAtividades: vi.fn(async () => PAINEL),
  painelAvaliacoes: vi.fn(async () => ({ total: 2, media: 4.5, porNota: { 1: 0, 2: 0, 3: 0, 4: 1, 5: 1 }, serie: PAINEL.media, melhores: [AVALIACAO], piores: [AVALIACAO] })),
  painelColaboradores: vi.fn(async () => ({ linhas: [LINHA, ZERADA], melhorAvaliado: LINHA, maisAtividades: LINHA, maisTempo: LINHA })),
  listaDoNumero: vi.fn(async () => ({
    tipo: "atividades", total: 1, pagina: 1, horas: 1.5,
    linhas: [{ id: "a1", osId: "o1", numero: "OS-0001", cliente: "Hospital Fictício", local: null, titulo: "Visita", tipo: "Preventiva", colaboradores: ["Marta Fictícia"], situacao: "CONCLUIDA", quando: new Date("2026-12-22T15:00:00Z"), semHora: false, horas: 1.5 }],
  })),
}));

const FORM_LISTA = { id: "f.q|a1|e1", osId: "o1", numero: "OS-0001", cliente: "Hospital Fictício", equipamento: "Split da recepção", formulario: "Qualidade", colaborador: "Marta Fictícia", em: "2026-12-22T15:00:00.000Z", resposta: null, pontos: 7, maximo: 8 };
const est2 = vi.hoisted(() => ({ temAvaliado: true, vazio: false, comOrcamentos: true }));
vi.mock("@/lib/relatorios-operacional/formularios-server", () => ({
  painelFormularios: vi.fn(async (_c: unknown, form: string | null) => est2.vazio ? { forms: [], total: 0, aberto: null } : {
    total: 12, forms: [{ chave: "f.q", nome: "Qualidade", respondidos: 9 }, { chave: "g.split", nome: "Checklist Split", respondidos: 3 }],
    aberto: { chave: form ?? "f.q", nome: "Qualidade", respondidos: 9, perguntas: [
      { id: "k1", texto: "Estado geral", tipo: "Seleção única", formato: "opcoes", ativa: true, respostas: 9, opcoes: [{ valor: "Bom & limpo", quantas: 6 }, { valor: "Ruim", quantas: 0 }], numeros: null, ultimas: [] },
      { id: "k2", texto: "Temperatura", tipo: "Número", formato: "numero", ativa: false, respostas: 2, opcoes: [], numeros: { media: 10.5, menor: 9, maior: 12 }, ultimas: [{ texto: "12", osId: "o1", numero: "OS-0001" }] },
    ] },
  }),
  painelPontuacao: vi.fn(async () => ({ temAvaliado: est2.temAvaliado, linhas: est2.vazio ? [] : [{ id: "t1", nome: "Marta Fictícia", foto: null, posicao: 1, formularios: 2, pontos: 7, maximo: 8, percentual: 87.5 }] })),
}));
vi.mock("@/lib/relatorios-operacional/mapa-server", () => ({
  painelMapa: vi.fn(async () => ({ total: 9, noMapa: 7, semEndereco: 2, locais: [{ id: "un1", cliente: "Hospital Fictício", local: "Matriz", cidade: "Goiânia", lat: -16.6, lng: -49.2, quantas: 7 }] })),
}));

vi.mock("@/lib/modulos/servidor", async (orig) => ({ ...(await orig<object>()), temModulo: vi.fn(async () => est2.comOrcamentos) }));
const SERIE = (a: number, b: number) => ({ porMes: false, pontos: [{ chave: "2026-12-22", valor: a }, { chave: "2026-12-23", valor: b }] });
vi.mock("@/lib/relatorios-operacional/orcamentos-server", () => ({
  painelOrcamentos: vi.fn(async () => ({
    aprovados: { quantos: 3, valor: 12338.8 }, recusados: { quantos: 1, valor: 2680 }, produtos: { quantos: 2, valor: 4338.8 }, servicos: { quantos: 3, valor: 8000 },
    serieAprovados: SERIE(12338.8, 0), serieRecusados: SERIE(0, 2680),
  })),
}));
vi.mock("@/lib/relatorios-operacional/ordens-server", () => ({
  painelOrdens: vi.fn(async () => ({
    abertas: 5, concluidas: 4, atrasadas: 0, serieAbertas: SERIE(5, 0), serieConcluidas: SERIE(1, 3),
    porTipo: [{ id: "prev", nome: "Preventiva", quantas: 3 }, { id: "varios", nome: "Mais de um tipo", quantas: 1 }, { id: "sem", nome: "Sem tipo", quantas: 1 }],
  })),
}));

vi.mock("@/lib/relatorios-operacional/veiculos-server", async (orig) => ({
  ...(await orig<object>()),
  painelVeiculosDaTela: vi.fn(async (_c: unknown, veCustos: boolean) => ({
    custos: veCustos ? {
      veiculos: [
        { id: "v1", placa: "FIC0A01", modelo: "Furgão fictício", grupos: { combustivel: 200, pedagio: 0, manutencao: 50, documentos: 0 }, total: 250, km: 500, porKm: 0.5 },
        { id: null, placa: "Sem veículo", modelo: "", grupos: { combustivel: 0, pedagio: 12.5, manutencao: 0, documentos: 0 }, total: 12.5, km: null, porKm: null },
      ],
      grupos: { combustivel: 200, pedagio: 12.5, manutencao: 50, documentos: 0 }, total: 262.5, aprovar: { quantas: 1, valor: 71.4 }, semConta: { quantas: 0, valor: 0 },
    } : null,
    emUso: 1, parados: 2, manutencao: 1, total: 4, usos: 3, horas: 110 + 20 / 60, serie: SERIE(1, 0),
    veiculos: [{ id: "v1", placa: "FIC0A01", modelo: "Furgão fictício", status: "ATIVO", usado: true, dias: 3, horas: 110 + 20 / 60 }],
  })),
}));
const SOMA = (quantas: number, valor: number) => ({ quantas, valor });
vi.mock("@/lib/relatorios-operacional/despesas-server", () => ({
  painelDespesasDaTela: vi.fn(async (_c: unknown, veOrcamentos: boolean) => ({
    total: SOMA(4, 100.5), reembolsadas: SOMA(1, 30), pendentes: SOMA(2, 50.5), empresa: SOMA(1, 20), aguardando: 1, orcamentos: veOrcamentos ? { quantos: 1, valor: 80 } : null,
    porTipo: [{ id: "PEDAGIO", nome: "Pedágio", quantas: 4, valor: 100.5 }], porColaborador: [{ id: "t1", nome: "Marta Fictícia", quantas: 4, valor: 100.5 }],
  })),
}));
const LOCAL = (i: number) => ({ id: `un${i}`, cliente: "Hospital Fictício", local: `Bloco ${i}`, situacoes: { REALIZADA: 2, ATRASADA: i === 1 ? 1 : 0, NAO_REALIZADA: 0, PREVISTA: 0 } });
vi.mock("@/lib/relatorios-operacional/climatizacao-server", () => ({
  painelClimatizacao: vi.fn(async (_c: unknown, vePmoc: boolean) => ({
    pmoc: vePmoc ? { meses: { de: "2026-12", ate: "2026-12" }, situacoes: { REALIZADA: 24, ATRASADA: 1, NAO_REALIZADA: 0, PREVISTA: 0 }, total: 25, percentual: 96, locais: Array.from({ length: 12 }, (_, i) => LOCAL(i + 1)) } : null,
    retornos: 2, garantias: 1, retornoDias: 30, temTipos: true,
    equipamentos: [{ id: "q1", nome: "Split da recepção", cliente: "Hospital Fictício", local: "Bloco 1", retornos: 2 }], tecnicos: [{ id: "t1", nome: "Marta Fictícia", quantas: 1 }],
  })),
}));

const pagina = async (qs = "") => {
  est.qs = qs;
  const { default: Pagina } = await import("@/app/(dashboard)/relatorios/page");
  return renderToStaticMarkup(await Pagina({ searchParams: Promise.resolve(Object.fromEntries(new URLSearchParams(qs))) }));
};
const texto = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ");
const links = (html: string) => [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, "&"));
const pedaco = (html: string, de: string, ate?: string) => { const i = html.indexOf(de); expect(i, de).toBeGreaterThan(-1); const j = ate ? html.indexOf(ate, i + 1) : -1; return html.slice(i, j < 0 ? undefined : j); };

beforeEach(() => { est2.temAvaliado = true; est2.vazio = false; est2.comOrcamentos = true; est.user = { id: "u1", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null }; });

describe("Relatórios do Operacional: a página", () => {
  it("as abas na ordem do Field, os botões e o período aberto nos últimos 7 dias", async () => {
    const html = await pagina();
    const abas = pedaco(html, "data-faixa-abas", "data-barra-periodo");
    expect(texto(abas.slice(abas.indexOf(">") + 1)).trim()).toMatch(/^Atividades Avaliações Colaboradores Formulários Pontuação de formulários Mapa de calor Orçamentos Ordens de serviço Prazos Veículos Despesas Climatização/);
    expect(links(abas)).toContain("/relatorios?aba=prazos");
    for (const b of ['data-exportar="pdf"', 'data-exportar="xlsx"', "data-atualizar"]) expect(html).toContain(b);
    expect(texto(html)).toContain("Últimos 7 dias");
  });

  it("os 8 cartões, na ordem, cada um abrindo a lista dele com os filtros da tela", async () => {
    const html = await pagina("clienteId=c1&periodo=30d");
    const cartoes = [...html.matchAll(/data-cartao="(\w+)"/g)].map((m) => m[1]);
    expect(cartoes).toEqual(["pendentes", "agendadas", "deslocamento", "andamento", "pausadas", "impedidas", "concluidas", "canceladas"]);
    for (const c of cartoes) {
      const href = links(pedaco(html, `data-cartao="${c}"`))[0];
      const p = new URLSearchParams(href.split("?")[1]);
      expect([p.get("lista"), p.get("clienteId"), p.get("periodo")], c).toEqual([c, "c1", "30d"]);
    }
    expect(texto(pedaco(html, 'data-cartao="concluidas"', "data-cartao=\"canceladas\""))).toContain("1.234");
  });

  it("cada número na cor da situação dele, com o período embaixo; Pendentes e Atrasadas são de todo o período", async () => {
    const html = await pagina();
    const cartao = (id: string) => pedaco(html, `data-cartao="${id}"`, 'data-cartao="');
    for (const [id, s] of [["agendadas", "AGENDADA"], ["deslocamento", "EM_DESLOCAMENTO"], ["andamento", "EM_ANDAMENTO"], ["pausadas", "PAUSADA"], ["impedidas", "IMPEDIDA"], ["concluidas", "CONCLUIDA"]] as const) {
      expect(cartao(id), id).toContain(`color:${COR_SITUACAO[s].borda}`);
      expect(texto(cartao(id)), id).toContain("Últimos 7 dias");
    }
    expect(texto(cartao("pendentes"))).toContain("Todo o período");
    const os = await pagina("aba=ordens&mes=2026-12");
    expect(texto(pedaco(os, 'data-cartao="os-concluidas"', 'data-cartao="os-atrasadas"'))).toContain("Dezembro de 2026");
    expect(texto(pedaco(os, 'data-cartao="os-atrasadas"', "data-bloco"))).toContain("Todo o período");
  });

  it("os pontos com dado e os tipos também abrem a lista; o ponto zerado não é link", async () => {
    const html = await pagina();
    const l = links(html);
    expect(l.some((h) => h.includes("lista=concluidas") && h.includes("em=2026-12-22"))).toBe(true);
    expect(l.some((h) => h.includes("lista=avaliacoes") && h.includes("em=2026-12-22"))).toBe(true);
    expect(l.some((h) => h.includes("em=2026-12-23"))).toBe(false);
    expect(l.some((h) => h.includes("lista=periodo") && h.includes("tipo=prev"))).toBe(true);
    expect(l.some((h) => h.includes("lista=periodo") && h.includes("tipo=sem"))).toBe(true);
  });

  it("Avaliações: a média, as barras de 5 a 1 (a sem nota não é link) e as avaliações com a OS", async () => {
    const html = await pagina("aba=avaliacoes");
    expect([...html.matchAll(/data-item="(\d)"/g)].map((m) => m[1])).toEqual(["5", "4", "3", "2", "1"]);
    const l = links(html);
    expect(l.some((h) => h.includes("nota=5"))).toBe(true);
    expect(l.some((h) => h.includes("nota=1"))).toBe(false);
    expect(l).toContain("/ordens/o1");
    expect(texto(html)).toContain("4,50");
  });

  it("Colaboradores: os três destaques e a tabela; média, avaliações, atividades e tempo abrem a lista de cada um", async () => {
    const html = await pagina("aba=colaboradores");
    const t = texto(html);
    for (const x of ["Melhor avaliado", "Mais atividades concluídas", "Mais tempo em atividades", "58h 33min"]) expect(t).toContain(x);
    const l = links(html).filter((h) => h.includes("colab=t1"));
    expect(l.some((h) => h.includes("lista=avaliacoes"))).toBe(true);
    expect(l.some((h) => h.includes("lista=concluidas"))).toBe(true);
    expect(l.some((h) => h.includes("lista=os-atendidas"))).toBe(true);
    expect(t).toContain("OS atendidas");
    expect(links(html).some((h) => h.includes("colab=t2") && h.includes("lista=avaliacoes"))).toBe(false);
  });

  it("a lista do número: o total, a volta para a aba com os filtros e a OS; sem OS › Visualizar, as linhas não são link", async () => {
    const html = await pagina("aba=colaboradores&lista=concluidas&colab=t1&clienteId=c1");
    expect(texto(html)).toContain("Atividades concluídas · Marta Fictícia");
    expect(html).toContain('data-total="1"');
    expect(texto(html)).toContain("1 atividade · 1h 30min");
    expect(links(html)).toContain("/ordens/o1");
    const volta = new URLSearchParams(links(pedaco(html, "data-lista-numero"))[0].split("?")[1]);
    expect([volta.get("aba"), volta.get("clienteId"), volta.get("lista"), volta.get("colab")]).toEqual(["colaboradores", "c1", null, null]);
    est.user = { ...est.user, role: "OPERADOR", permissoes: montarPermissoes({ relatorios: ["visualizar"] }) };
    const sem = await pagina("lista=concluidas");
    expect(sem).not.toContain('href="/ordens/o1"');
    expect(sem).not.toContain("data-exportar");
  });

  it("o técnico não escolhe colaborador; sem Relatórios › Visualizar, a página não abre", async () => {
    expect(texto(await pagina("tecnicoId=t1"))).toContain("Colaboradores: Marta Fictícia");
    est.user = { ...est.user, role: "OPERADOR", tecnicoId: "t1", permissoes: { ...PRESETS.TECNICO, relatorios: { visualizar: true } } };
    expect(texto(await pagina("tecnicoId=t1"))).not.toContain("Colaboradores: Marta Fictícia");
    est.user = { ...est.user, permissoes: montarPermissoes({ ordens: ["visualizar"] }) };
    await expect(pagina()).rejects.toThrow("redirect /sem-permissao");
  });
});

describe("Relatórios do Operacional: as regras puras", () => {
  it("a aba e os endereços: a troca de aba leva os filtros e larga a lista; o Exportar leva a lista", () => {
    expect(["avaliacoes", "qualquer", undefined].map(lerAba)).toEqual(["avaliacoes", "atividades", "atividades"]);
    const sp = { periodo: "mes", clienteId: "c1", lista: "concluidas", em: "2026-12-01", pagina: "3" };
    const p = (h: string) => Object.fromEntries(new URLSearchParams(h.split("?")[1] ?? ""));
    expect(p(hrefAba("avaliacoes", sp))).toEqual({ aba: "avaliacoes", periodo: "mes", clienteId: "c1" });
    expect(p(hrefLista("atividades", sp, { lista: "avaliacoes" }))).toMatchObject({ lista: "avaliacoes", clienteId: "c1", periodo: "mes" });
    expect(p(hrefLista("atividades", sp, { lista: "avaliacoes" }))).not.toHaveProperty("em");
    expect(p(hrefExportar("atividades", sp, "xlsx"))).toMatchObject({ formato: "xlsx", lista: "concluidas", em: "2026-12-01", clienteId: "c1" });
  });

  it("os textos: horas, média, ponto e o nome da lista", () => {
    expect([58.55, 0, 0.999, 2].map(textoHorasMin)).toEqual(["58h 33min", "0min", "1h 0min", "2h 0min"]);
    expect([textoMedia(4.6667), textoMedia(null)]).toEqual(["4,67", "—"]);
    expect([textoPonto("2026-12-20"), textoPonto("2026-12")]).toEqual(["20/12/2026", "dez/2026"]);
    expect(tituloDaLista({ lista: "avaliacoes", em: null, nota: 5, colab: null, tipo: null }, {})).toBe("Avaliações · Nota 5");
    expect(tituloDaLista({ lista: "periodo", em: null, nota: null, colab: null, tipo: "prev" }, { tipo: "Preventiva" })).toBe("Atividades do período · Preventiva");
  });

  it("o eixo de contagem só tem marca inteira", () => {
    for (const m of [0, 1, 2, 3, 4, 5, 7, 11, 60, 999]) {
      const { topo, marcas } = eixoContagem(m);
      expect(marcas.every(Number.isInteger), String(m)).toBe(true);
      expect(topo).toBeGreaterThanOrEqual(m);
      expect(marcas.length).toBeGreaterThan(1);
    }
  });

  it("a planilha: a distribuição fecha no total e a tabela leva o tempo em horas e em texto", () => {
    const tipos = secoesAtividades(PAINEL as any).find((s) => s.titulo === "Por tipo de OS")!;
    expect(tipos.linhas.map((l) => l.celulas)).toEqual([["Preventiva", 9, 75], ["Sem tipo", 3, 25], ["Total", 12, 100]]);
    expect(secoesColaboradores({ linhas: [LINHA] } as any)[0].linhas[0].celulas).toEqual(["Marta Fictícia", 4.5, 2, 12, 9, "58h 33min", 58.55]);
    expect(relatorioTabela("avaliacoes", null, [], [], "2026-12-23")).toMatchObject({ titulo: "Relatório de avaliações", arquivo: "relatorio-avaliacoes-2026-12-23" });
  });
});

describe("Relatórios: Formulários, Pontuação e Mapa de calor", () => {
  const q = (href: string) => Object.fromEntries(new URLSearchParams(href.split("?")[1]));

  it("Formulários: cada formulário troca as respostas, e todo número abre a lista dele com os filtros da tela", async () => {
    const html = await pagina("aba=formularios&clienteId=c1&form=g.split");
    expect(q(links(pedaco(html, 'data-form="f.q"'))[0])).toMatchObject({ aba: "formularios", form: "f.q", clienteId: "c1" });
    expect(q(links(pedaco(html, 'data-form="f.q"'))[1])).toMatchObject({ lista: "formularios", form: "f.q", clienteId: "c1" });
    const k1 = pedaco(html, 'data-pergunta="k1"', 'data-pergunta="k2"').split("<summary")[1];
    expect(links(k1).map(q)).toContainEqual({ aba: "formularios", clienteId: "c1", lista: "formularios", form: "g.split", campo: "k1", valor: "Bom & limpo" });
    const k2 = texto(pedaco(html, 'data-pergunta="k2"'));
    expect(k2).toContain("versão anterior");
    expect(k2).toMatch(/Média 10,5 Menor 9 Maior 12/);
    expect(links(pedaco(html, 'data-pergunta="k2"'))).toContain("/ordens/o1");
  });

  it("sem OS › Visualizar, a última resposta mostra o número da OS sem link", async () => {
    est.user = { ...est.user, role: "OPERADOR", permissoes: montarPermissoes({ relatorios: ["visualizar"] }) };
    const html = await pagina("aba=formularios");
    expect(html).toContain("OS-0001");
    expect(links(html)).not.toContain("/ordens/o1");
  });

  it("Pontuação: o pódio e a classificação abrem os formulários avaliados do colaborador", async () => {
    const html = await pagina("aba=pontuacao");
    expect(q(links(pedaco(html, 'data-podio="t1"'))[0])).toMatchObject({ lista: "pontuados", colab: "t1" });
    const linha = pedaco(html, 'data-colaborador="t1"');
    expect(texto(linha)).toMatch(/7 de 8/);
    expect(texto(linha)).toContain("87,5%");
    est2.vazio = true;
    expect(texto(await pagina("aba=pontuacao"))).toContain("Nenhum formulário avaliado no período.");
    est2.temAvaliado = false;
    expect(texto(await pagina("aba=pontuacao"))).toContain("Nenhum formulário vale pontos.");
    expect(texto(await pagina("aba=formularios"))).toContain("Nenhum formulário respondido no período.");
  });

  it("Mapa de calor: as atividades no mapa, as sem endereço e cada local abrem a lista", async () => {
    const html = await pagina("aba=mapa&tecnicoId=t1");
    const locais = links(html).filter((h) => h.includes("lista=periodo")).map(q);
    expect(locais.map((l) => l.local)).toEqual(["com", "sem", "un1"]);
    expect(locais.every((l) => l.tecnicoId === "t1" && l.aba === "mapa")).toBe(true);
    expect(html).toContain("data-mapa-tela-cheia");
  });

  it("a lista de formulários abre a OS na aba Formulários e volta para o mesmo formulário", async () => {
    const { listaDoNumero } = await import("@/lib/relatorios-operacional/servidor");
    vi.mocked(listaDoNumero).mockResolvedValueOnce({ tipo: "formularios", total: 1, pagina: 1, pergunta: null, pontos: 7, maximo: 8, linhas: [FORM_LISTA] } as any);
    const html = await pagina("aba=formularios&lista=formularios&form=f.q");
    expect(links(html)).toContain("/ordens/o1?aba=formularios");
    expect(q(links(html.slice(html.lastIndexOf("<a", html.indexOf("data-voltar-aba"))))[0])).toMatchObject({ aba: "formularios", form: "f.q" });
    expect(texto(html)).toContain("7 de 8 pontos · 87,5%");
  });

  it("as regras: chave do formulário, número digitado, máximo e pontos", () => {
    expect([lerChaveForm("f.abc"), lerChaveForm("x.abc"), lerChaveForm("f.a'b"), lerChaveForm("f.a.b"), lerChaveForm("")]).toEqual([{ origem: "formulario", id: "abc" }, null, null, null, null]);
    expect(["12,5", "12.5", "R$ 1.234,56", "abc", "", null].map(numeroDaResposta)).toEqual([12.5, 12.5, 1234.56, null, null, null]);
    const unica: CampoRelatorio = { id: "a", label: "a", tipo: "SELECAO_UNICA", opcoes: ["Bom", "Ruim"], pontos: { Bom: 5 }, ordem: 1, ativo: true };
    const multipla = { ...unica, id: "b", tipo: "MULTIPLA_ESCOLHA", opcoes: ["x", "y"], pontos: { x: 2, y: 3 } };
    expect([maximoDaPergunta(unica), maximoDaPergunta(multipla)]).toEqual([5, 5]);
    const campos = new Map([["a", unica], ["b", multipla]]);
    // A pergunta sem resposta não entra no máximo; a respondida com 0 ponto entra
    expect(pontosDoPreenchimento(campos, [{ campo: "a", resposta: "Ruim", arquivo: false }])).toEqual({ pontos: 0, maximo: 5 });
    expect(pontosDoPreenchimento(campos, [{ campo: "a", resposta: "Bom", arquivo: false }, { campo: "b", resposta: '["x"]', arquivo: false }])).toEqual({ pontos: 7, maximo: 10 });
    expect([percentualDosPontos(7, 8), percentualDosPontos(0, 0)]).toEqual([87.5, null]);
  });
});

describe("Relatórios: Orçamentos, Ordens de serviço e Prazos", () => {
  const q = (href: string) => Object.fromEntries(new URLSearchParams(href.split("?")[1]));

  it("Orçamentos: os quatro totais em reais e os dois gráficos abrem a lista, com Cliente e Vendedor", async () => {
    const html = await pagina("aba=orcamentos&vendedorId=uV&clienteId=c1");
    expect([...html.matchAll(/data-cartao="(\w+)"/g)].map((m) => m[1])).toEqual(["aprovados", "recusados", "produtos", "servicos"]);
    expect(q(links(pedaco(html, 'data-cartao="aprovados"'))[0])).toEqual({ aba: "orcamentos", clienteId: "c1", vendedorId: "uV", lista: "orc-aprovados" });
    expect(texto(html)).toMatch(/R\$\s?12\.338,80/);
    const pontos = links(html).map(q).filter((l) => l.em).map((l) => [l.lista, l.em]);
    expect(pontos).toEqual([["orc-aprovados", "2026-12-22"], ["orc-recusados", "2026-12-23"]]);
    const t = texto(html);
    expect(t).toContain("Vendedor: Vera Fictícia");
    expect(html).not.toContain('data-filtro-a-vista="tecnicoId"');
  });

  it("sem Orçamentos › Visualizar, ou com o módulo desligado, a aba some, e nem ela nem a lista abrem pelo endereço", async () => {
    const sem = { ...est.user, role: "OPERADOR", permissoes: montarPermissoes({ relatorios: ["visualizar"], ordens: ["visualizar"] }) };
    const admin = est.user;
    for (const preparar of [() => { est.user = sem; }, () => { est.user = admin; est2.comOrcamentos = false; }]) {
      preparar();
      const html = await pagina();
      expect(texto(pedaco(html, "data-faixa-abas", "data-barra-periodo"))).not.toContain("Orçamentos");
      await expect(pagina("aba=orcamentos")).rejects.toThrow("redirect /sem-permissao");
      await expect(pagina("aba=atividades&lista=orc-aprovados")).rejects.toThrow("redirect /sem-permissao");
    }
  });

  it("Ordens de serviço: os três cartões, os tipos e o desempenho por dia abrem a lista; o zerado não é link", async () => {
    const html = await pagina("aba=ordens&tecnicoId=t1");
    const l = links(html).map(q);
    expect(q(links(pedaco(html, 'data-cartao="os-abertas"'))[0])).toMatchObject({ lista: "os-abertas", tecnicoId: "t1" });
    expect(l.filter((x) => x.tipo).map((x) => [x.lista, x.tipo])).toEqual([["os-abertas", "prev"], ["os-abertas", "varios"], ["os-abertas", "sem"]]);
    expect(l.filter((x) => x.em).map((x) => [x.lista, x.em])).toEqual([["os-abertas", "2026-12-22"], ["os-concluidas", "2026-12-22"], ["os-concluidas", "2026-12-23"]]);
    expect(texto(html)).toMatch(/Abertas .*Concluídas/);
  });

  it("o endereço antigo do Cumprimento de prazos abre a aba Prazos no mês, com os filtros e a volta", async () => {
    const { default: Antiga } = await import("@/app/(dashboard)/ordens/cumprimento/page");
    const ir = (qs: string) => Antiga({ searchParams: Promise.resolve(Object.fromEntries(new URLSearchParams(qs))) }).then(() => "", (e: Error) => e.message.replace("redirect ", ""));
    expect(q(await ir("clienteId=c1&contratoId=ct1&periodo=todos"))).toEqual({ aba: "prazos", periodo: "todos", clienteId: "c1", contratoId: "ct1" });
    const semPeriodo = q(await ir("voltar=relatorios"));
    expect(semPeriodo).toMatchObject({ aba: "prazos", voltar: "relatorios" });
    expect(semPeriodo.mes).toMatch(/^\d{4}-\d{2}$/);
    est.user = { ...est.user, role: "OPERADOR", permissoes: montarPermissoes({ ordens: ["visualizar"] }) };
    expect(await ir("")).toBe("/ordens");
  });

  it("aberta pelos Relatórios do Financeiro, a seta volta para eles", async () => {
    expect(await pagina("aba=ordens&voltar=relatorios")).toContain("data-voltar=");
    expect(await pagina("aba=ordens")).not.toContain("data-voltar=");
  });
});

describe("Relatórios: Veículos, Despesas e Climatização", () => {
  const q = (href: string) => Object.fromEntries(new URLSearchParams(href.split("?")[1]));
  const cartoes = (html: string) => [...html.matchAll(/data-cartao="([\w-]+)"/g)].map((m) => m[1]);
  const daLista = (html: string, lista: string) => links(html).map(q).filter((l) => l.lista === lista);

  it("Veículos: cada cartão, o dia do gráfico e o veículo abrem a lista, com os filtros da tela", async () => {
    const html = await pagina("aba=veiculos&veiculoId=v1&periodo=30d");
    expect(cartoes(html)).toEqual(["vei-uso", "vei-parados", "vei-manutencao", "vei-todos", "vei-usos", "vei-tempo"]);
    for (const c of ["vei-uso", "vei-parados", "vei-manutencao", "vei-todos", "vei-usos"]) expect(q(links(pedaco(html, `data-cartao="${c}"`))[0])).toEqual({ aba: "veiculos", lista: c, veiculoId: "v1", periodo: "30d" });
    expect(daLista(html, "vei-usos").filter((l) => l.em).map((l) => l.em)).toEqual(["2026-12-22"]);
    expect(daLista(html, "vei-usos").filter((l) => l.veiculo).every((l) => l.veiculo === "v1")).toBe(true);
    expect(texto(html)).toContain("110h 20min");
    expect(texto(html)).toContain("Veículo: FIC0A01");
  });

  it("Veículos: o custo por veículo abre os lançamentos de cada número e diz o que ficou fora", async () => {
    const html = await pagina("aba=veiculos&periodo=30d");
    const abertas = daLista(html, "vei-custos").map((l) => [l.veiculo ?? "", l.cat ?? ""].join("|"));
    expect(new Set(abertas)).toEqual(new Set(["v1|combustivel", "v1|manutencao", "v1|", "sem|pedagio", "sem|", "|combustivel", "|pedagio", "|manutencao", "|"]));
    expect(daLista(html, "vei-custos").every((l) => l.periodo === "30d")).toBe(true);
    expect(texto(html)).toMatch(/R\$\s?0,50 por km/);
    expect(texto(html)).toMatch(/Fora da soma: R\$\s?71,40 em despesas de campo por aprovar\./);
  });

  it("Despesas: os totais em reais, o tipo e o colaborador abrem a lista", async () => {
    const html = await pagina("aba=despesas");
    expect(cartoes(html)).toEqual(["des-total", "des-pendentes", "des-reembolsadas", "des-empresa", "orc-despesas"]);
    expect(html).toMatch(/lista=des-aprovar[^>]*data-a-aprovar="true">1 despesa aguardando aprovação|data-a-aprovar="true"[^>]*lista=des-aprovar[^>]*>1 despesa aguardando aprovação/);
    for (const c of cartoes(html)) expect(q(links(pedaco(html, `data-cartao="${c}"`))[0])).toEqual({ aba: "despesas", lista: c });
    expect(daLista(html, "des-total").filter((l) => l.cat || l.colab).map((l) => l.cat ?? l.colab)).toEqual(["PEDAGIO", "t1"]);
    expect(texto(html)).toMatch(/R\$\s?50,50\s+2 despesas\b.*1 despesa aguardando aprovação/);
  });

  it("Climatização: o PMOC por situação e por local, os equipamentos e os técnicos abrem a lista; o zerado não é link", async () => {
    const html = await pagina("aba=climatizacao&clienteId=c1");
    expect(cartoes(html)).toEqual(["pmoc-REALIZADA", "pmoc-ATRASADA", "pmoc-NAO_REALIZADA", "pmoc-PREVISTA"]);
    const pmoc = daLista(html, "pmoc");
    expect(pmoc.every((l) => l.clienteId === "c1")).toBe(true);
    expect(pmoc.filter((l) => l.local && l.sit === "ATRASADA").map((l) => l.local)).toEqual(expect.arrayContaining(["un1"]));
    expect(pmoc.some((l) => l.local && l.sit === "NAO_REALIZADA")).toBe(false);
    expect(new Set(pmoc.map((l) => l.local).filter(Boolean)).size).toBe(10);
    expect(texto(html)).toContain("Mostrar os 12 locais");
    expect(texto(html)).toContain("dez/2026 · 25 manutenções · 96% cumprido");
    expect(daLista(html, "retornos").some((l) => l.equip === "q1")).toBe(true);
    expect(daLista(html, "garantias").some((l) => l.colab === "t1")).toBe(true);
  });

  it("sem a permissão ou com o módulo desligado: sem Veículos e Despesas, sem reais e sem o PMOC, nem pelo endereço", async () => {
    const admin = est.user, sem = { ...admin, role: "OPERADOR", permissoes: montarPermissoes({ relatorios: ["visualizar"], ordens: ["visualizar"] }) };
    for (const preparar of [() => { est.user = sem; }, () => { est.user = admin; est2.comOrcamentos = false; }]) {
      preparar();
      const abas = texto(pedaco(await pagina(), "data-faixa-abas", "data-barra-periodo"));
      expect(abas).not.toMatch(/Veículos|Despesas/);
      expect(abas).toContain("Climatização");
      const clima = await pagina("aba=climatizacao");
      expect(clima).not.toContain('data-bloco="pmoc"');
      expect(clima).toContain('data-bloco="equipamentos-retorno"');
      for (const qs of ["aba=veiculos", "aba=despesas", "aba=climatizacao&lista=pmoc", "aba=atividades&lista=des-total", "aba=atividades&lista=vei-todos", "aba=climatizacao&lista=orc-despesas"]) await expect(pagina(qs), qs).rejects.toThrow("redirect /sem-permissao");
    }
  });

  it("quem vê o Financeiro e não vê orçamentos: as despesas abrem, sem o total dos orçamentos", async () => {
    est.user = { ...est.user, role: "OPERADOR", permissoes: montarPermissoes({ relatorios: ["visualizar"], financeiro: ["visualizar"] }) };
    expect(cartoes(await pagina("aba=despesas"))).toEqual(["des-total", "des-pendentes", "des-reembolsadas", "des-empresa"]);
    await expect(pagina("aba=despesas&lista=orc-despesas")).rejects.toThrow("redirect /sem-permissao");
  });

  it("as regras: o deslocamento simultâneo conta uma vez, e o PMOC é por mês", () => {
    const h = 3_600_000;
    expect(horasDosTrajetos([])).toBe(0);
    expect(horasDosTrajetos([[2 * h, 4 * h], [0, 3 * h], [5 * h, 6 * h], [5 * h, 5.5 * h]])).toBe(5);
    const agora = new Date("2026-12-23T12:00:00Z");
    expect(mesesDoPmoc({ de: "2026-12-17", ate: "2026-12-23" }, agora)).toEqual({ de: "2026-12", ate: "2026-12" });
    expect(mesesDoPmoc({ de: "2026-11-28", ate: "2026-12-04" }, agora)).toEqual({ de: "2026-12", ate: "2026-12" });
    expect(mesesDoPmoc({ de: "2026-10-01", ate: "2026-12-31" }, agora)).toEqual({ de: "2026-10", ate: "2026-12" });
    expect(mesesDoPmoc(null, agora)).toEqual({ de: null, ate: "2026-12" });
  });
});
