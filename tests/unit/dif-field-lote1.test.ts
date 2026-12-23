/**
 * Comparação com o Field, lote 1 (menu, Início e notificações): as regras puras. O banco está em dif-field-lote1-pg e a
 * tela do sino em notificacoes-ui.
 */
import { describe, expect, it } from "vitest";
import { agruparPorDia, caminhoInterno, estaLida, rotuloDoGrupo } from "@/lib/notificacoes/regras";
import { acessoDaRota, comNovoAcesso, haQuantoTempo, lerAcessos, MAX_RECENTES, type Acesso } from "@/lib/recentes/regras";
import { linhaDoInicio, contagemPorSituacao, hrefPainelDia } from "@/lib/dashboard/operacao-dia";
import { situacaoDaAtividade } from "@/lib/operacao/situacao";
import { separarAtendimentos, tituloRepetido } from "@/lib/equipamentos/atendimentos";
import { situacaoDaLocalizacao } from "@/lib/colaborador/localizacao";
import { duracaoDaViagem } from "@/lib/viagens/lista-server";
import { relatoriosDoOperacional, voltaDoRelatorio } from "@/lib/relatorios/operacional";
import { permissoesTotais, permissoesVazias, montarPermissoes } from "@/lib/permissoes";

const ID = "cmxyp85rw00a27dx19bcx1wba";
const AGORA = new Date("2026-12-23T15:00:00Z");

describe("notificações (15 a 19)", () => {
  it("agrupa pelo dia de Brasília: Hoje, Ontem e a data", () => {
    // 01:00Z do dia 23 ainda é dia 22 em Brasília
    const g = agruparPorDia([{ em: "2026-12-23T12:00:00Z" }, { em: "2026-12-23T01:00:00Z" }, { em: "2026-12-18T12:00:00Z" }], AGORA);
    expect(g.map((x) => x.rotulo)).toEqual(["Hoje", "Ontem", "Sexta-feira, 18 de dezembro"]);
    expect(rotuloDoGrupo("2025-12-31", AGORA)).toBe("Quarta-feira, 31 de dezembro de 2025");
  });
  it("aviso antigo, sem texto, entra lido; só caminho interno vira link", () => {
    expect(estaLida({ corpo: null, lidoEm: null })).toBe(true);
    expect(estaLida({ corpo: "x", lidoEm: null })).toBe(false);
    expect([caminhoInterno("/ordens/1"), caminhoInterno("//fora.test"), caminhoInterno("https://fora.test"), caminhoInterno(null)]).toEqual(["/ordens/1", null, null, null]);
  });
});

describe("acessados recentemente (10)", () => {
  it("só a ficha de um registro conta", () => {
    expect(acessoDaRota(`/clientes/${ID}`)).toEqual({ tipo: "cliente", id: ID });
    expect(acessoDaRota(`/veiculos/${ID}/editar`)).toEqual({ tipo: "veiculo", id: ID });
    for (const p of ["/clientes", "/clientes/novo", "/ordens/cumprimento", "/ordens/conferir-materiais", "/veiculos/viagens", `/financeiro/${ID}`, "/"]) expect(acessoDaRota(p), p).toBeNull();
  });
  it("o aberto agora vai para o começo, sem repetir, até o limite", () => {
    let l: Acesso[] = [];
    for (let i = 0; i < 40; i++) l = comNovoAcesso(l, { tipo: "cliente", id: `cliente-${i}` }, AGORA);
    expect(l).toHaveLength(MAX_RECENTES);
    l = comNovoAcesso(l, { tipo: "cliente", id: "cliente-20" }, AGORA);
    expect(l[0].id).toBe("cliente-20");
    expect(l.filter((a) => a.id === "cliente-20")).toHaveLength(1);
  });
  it("gravação fora do formato é ignorada", () => {
    expect(lerAcessos(null)).toEqual([]);
    expect(lerAcessos({ itens: [{ tipo: "senha", id: ID, em: AGORA.toISOString() }, { tipo: "cliente", id: "../x", em: AGORA.toISOString() }, { tipo: "cliente", id: ID, em: "ontem" }, null] })).toEqual([]);
  });
  it("há quanto tempo", () => {
    const ha = (min: number) => haQuantoTempo(new Date(AGORA.getTime() - min * 60_000).toISOString(), AGORA);
    expect([ha(0), ha(5), ha(125), ha(24 * 60), ha(3 * 24 * 60)]).toEqual(["Agora", "Há 5 min", "Há 2 h", "Há 1 dia", "Há 3 dias"]);
  });
});

describe("Início (8, 12, 13) e Atividades do dia (1)", () => {
  it("a linha do dia", () => {
    expect(linhaDoInicio("2026-12-23", 4)).toBe("Quarta-feira, 23 de dezembro de 2026 · 4 atividades para hoje");
    expect(linhaDoInicio("2026-12-23", 1)).toContain("1 atividade para hoje");
    expect(linhaDoInicio("2026-12-23", 0)).toContain("nenhuma atividade para hoje");
    expect(linhaDoInicio("2026-12-23", null)).toBe("Quarta-feira, 23 de dezembro de 2026");
  });
  it("a pausa comum é Pausada; a de impedimento, Impedida", () => {
    const s = (pausasAbertas: { impedimento: boolean }[]) => situacaoDaAtividade({ status: "EM_ANDAMENTO", temExecutor: true, pausasAbertas });
    expect([s([]), s([{ impedimento: false }]), s([{ impedimento: false }, { impedimento: true }])]).toEqual(["EM_ANDAMENTO", "PAUSADA", "IMPEDIDA"]);
  });
  it("a sem executor conta como agendada e não tem linha própria", () => {
    const c = contagemPorSituacao([{ situacao: "PENDENTE" }, { situacao: "AGENDADA" }]);
    expect(c.find((x) => x.situacao === "PENDENTE")).toBeUndefined();
    expect(c.find((x) => x.situacao === "AGENDADA")?.quantidade).toBe(2);
  });
  it("as setas andam na tela em que estão", () => {
    expect(hrefPainelDia("2026-12-24", "2026-12-23", "/atividades-do-dia")).toBe("/atividades-do-dia?dia=2026-12-24");
    expect(hrefPainelDia("2026-12-23", "2026-12-23", "/atividades-do-dia")).toBe("/atividades-do-dia");
  });
});

describe("Atendimento do equipamento (95)", () => {
  const e = (id: string, status: string, data: string, equipamentoFeito = false) => ({ id, status, data, equipamentoFeito });
  it("começa pela última visita feita; o agendado vem depois, do mais próximo", () => {
    const r = separarAtendimentos([
      e("ag2", "AGENDADA", "2027-03-01"), e("ag1", "AGENDADA", "2027-01-10"), e("feita1", "CONCLUIDA", "2026-06-01"),
      e("feita2", "CONCLUIDA", "2026-12-01"), e("canc", "CANCELADA", "2027-02-01"),
    ]);
    expect(r.visitas.map((x) => x.id)).toEqual(["feita2", "feita1"]);
    expect(r.proximos.map((x) => x.id)).toEqual(["ag1", "ag2"]);
    expect(r.canceladas.map((x) => x.id)).toEqual(["canc"]);
  });
  it("o título igual ao tipo não se repete", () => {
    const t = (titulo: string) => tituloRepetido({ titulo, tipoServico: { nome: "Manutenção preventiva", cor: null } });
    expect([t("manutencao preventiva"), t("Troca do filtro")]).toEqual([true, false]);
    expect(tituloRepetido({ titulo: "x", tipoServico: null })).toBe(false);
  });
});

describe("Localização do colaborador (102)", () => {
  const s = (o: Partial<Parameters<typeof situacaoDaLocalizacao>[0]>) => situacaoDaLocalizacao({ campo: true, ativo: true, rastreio: true, ultima: null, ...o }, AGORA)?.estado ?? null;
  it("ativa até 24 h da última leitura; inativa depois ou sem nenhuma; desligada na empresa; fora do campo não se aplica", () => {
    expect(s({ ultima: new Date("2026-12-22T15:00:00Z") })).toBe("ATIVA");
    expect(s({ ultima: new Date("2026-12-22T14:59:00Z") })).toBe("INATIVA");
    expect(s({})).toBe("INATIVA");
    expect(s({ rastreio: false, ultima: AGORA })).toBe("DESLIGADA");
    expect([s({ campo: false }), s({ ativo: false })]).toEqual([null, null]);
  });
});

describe("Histórico de viagens (3)", () => {
  it("a duração: sem chegada, toque esquecido e relógio invertido ficam vazios", () => {
    const d = (saida: string, chegada: string | null) => duracaoDaViagem(new Date(saida), chegada ? new Date(chegada) : null);
    expect(d("2026-12-23T11:00:00Z", "2026-12-23T11:35:00Z")).toBe(35);
    expect(d("2026-12-23T11:00:00Z", null)).toBeNull();
    expect(d("2026-12-23T11:00:00Z", "2026-12-24T11:00:00Z")).toBeNull();
    expect(d("2026-12-23T11:00:00Z", "2026-12-23T10:00:00Z")).toBeNull();
  });
});

describe("Relatórios do operacional (4)", () => {
  const ids = (permissoes: any, ligado = (_: string) => true) => relatoriosDoOperacional({ permissoes, role: "OPERADOR" }, ligado).flatMap((g) => g.relatorios.map((r) => r.id));
  it("cada relatório pela permissão da tela dele e com o módulo ligado", () => {
    expect(ids(permissoesTotais())).toEqual(["atividades", "cumprimento-prazos", "manutencoes", "desempenho", "viagens", "posicao-estoque", "giro-abc", "movimentacoes-estoque"]);
    expect(ids(permissoesTotais(), (m) => m !== "veiculos" && m !== "estoque")).toEqual(["atividades", "cumprimento-prazos", "manutencoes", "desempenho"]);
    expect(ids(montarPermissoes({ estoque: ["visualizar"] } as any))).toEqual(["posicao-estoque", "giro-abc", "movimentacoes-estoque"]);
    expect(ids(permissoesVazias())).toEqual([]);
  });
  it("a volta é para a página de onde o relatório foi aberto", () => {
    expect([voltaDoRelatorio("operacional"), voltaDoRelatorio("relatorios"), voltaDoRelatorio("https://fora.test"), voltaDoRelatorio(null)]).toEqual(["/relatorios", "/financeiro/relatorios", null, null]);
    const todos = relatoriosDoOperacional({ permissoes: permissoesTotais(), role: "ADMIN" }, () => true).flatMap((g) => g.relatorios);
    expect(todos.find((r) => r.id === "cumprimento-prazos")?.href).toBe("/ordens/cumprimento?voltar=operacional");
    expect(todos.every((r) => !r.href.includes("voltar=relatorios"))).toBe(true);
  });
});
