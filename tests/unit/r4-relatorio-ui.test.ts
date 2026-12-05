// @vitest-environment happy-dom
/**
 * R4 (teste de campo 05/12): o relatório da atividade na TELA, num DOM de verdade (dados fictícios):
 *  - título pelo tipo ("RELATÓRIO DE VISTORIA"), CNPJ ou CPF conforme o caso, a LOCALIZAÇÃO com o endereço dela;
 *  - horas reais (chegada, início, fim, duração) e nada de hora agendada como início;
 *  - resumo no topo: contagem sem zeros, escopo, quem acompanhou, a tabela que é o índice (link para cada bloco);
 *  - vistoria: sem as etiquetas "0 OK / 1 Atenção", resumo de defeitos; situação, "Precisa" e QR no bloco;
 *  - higienização: produto (fabricante, registro) e método; conclusão; código de verificação; entrada do portal;
 *  - o editor da OS (aba Relatórios) e o cartão por tipo de OS em Configurações › Impressão da OS.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { AtividadeDocumento } from "@/components/relatorio/atividade-documento";
import { AcoesRelatorioAtividade } from "@/components/relatorio/acoes-relatorio-atividade";
import { montarConteudoAtividade, type EntradaConteudoAtividade } from "@/lib/relatorio-os/conteudo-atividade";
import { CONFIG_RELATORIO_PADRAO } from "@/lib/relatorio-os/config";
import type { BlocoEquipamento } from "@/lib/relatorio-os/dados";

vi.mock("@/components/ui/avisos", () => ({ toast: vi.fn() }));

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const bloco = (id: string, x: Partial<BlocoEquipamento> = {}): BlocoEquipamento => ({
  id, local: { principal: `Sala ${id}`, complemento: null, unidade: "Bloco Sul" }, titulo: `Split sala ${id}`, descricao: `Split sala ${id}`,
  fabricante: "Agratto", tag: `AC-0${id}`, numeroSerie: null, checklist: [], observacoes: [], fotos: [],
  resumoChecklist: { ok: 0, atencao: 1, naoSeAplica: 0, medicoes: 0, foraDaFaixa: 0 },
  checklistTipo: [{ atividade: "Vistoria", itens: [{ texto: "Dreno", status: "ATENCAO", observacao: "entupido", medicao: null, audio: false }] }],
  ...x,
});
const BLOCOS = [bloco("1", { situacao: "FUNCIONANDO", qr: "QR-7781" }), bloco("2", { situacao: "PARADO", necessidade: "Troca do compressor" })];

const CLIENTE = { nome: "Condomínio Exemplo", cpfCnpj: "45.723.174/0001-10", endereco: "Rua do Cliente", numero: "1", cidade: "Recife", estado: "PE" };
const ATIVIDADE = {
  id: "a1", titulo: "Vistoria ala sul", criadoEm: "2026-12-01T12:00:00Z", dataAgendada: "2026-12-05T11:00:00Z", respostas: [],
  iniciadaEm: "2026-12-05T12:10:00Z", concluidaEm: "2026-12-05T14:40:00Z", avisosCliente: [{ evento: "CHEGOU", registradoEm: "2026-12-05T12:02:00Z" }],
  observacao: "Dois equipamentos da ala sul com problema.", resumo: "2 equipamentos, 0 fotos", tecnico: { nome: "Rafael Moura" },
  acompanhanteNome: "Marta Nunes", acompanhanteFuncao: "Zeladora", relatorioConclusao: "A ala sul precisa de reparo.", relatorioProximoPasso: "Orçamento até 20/12.",
};
const entrada = (x: Partial<EntradaConteudoAtividade> = {}): EntradaConteudoAtividade => ({
  tipoOs: { nome: "Vistoria técnica", modeloRelatorio: "VISTORIA" }, atividade: ATIVIDADE, cliente: CLIENTE,
  unidade: { nome: "Bloco Sul", logradouro: "Av. da Localização", numero: "200", cidade: "Recife", estado: "PE" },
  blocos: BLOCOS, totalDaLocalizacao: 8, config: CONFIG_RELATORIO_PADRAO, ...x,
});

let el: HTMLElement, raiz: Root | null = null;
beforeEach(() => { el = document.createElement("div"); document.body.appendChild(el); });
afterEach(() => { if (raiz) act(() => raiz!.unmount()); raiz = null; el.remove(); vi.unstubAllGlobals(); });
const estatico = (no: React.ReactElement) => { el.innerHTML = renderToStaticMarkup(no); };
const montar = async (no: React.ReactElement) => { raiz = createRoot(el); await act(async () => raiz!.render(no)); };
const $ = (s: string) => el.querySelector<HTMLElement>(s);
const $$ = (s: string) => [...el.querySelectorAll<HTMLElement>(s)];
const texto = () => (el.textContent ?? "").replace(/\s+/g, " ");

function documento(x: Partial<EntradaConteudoAtividade> = {}) {
  const { blocos, ...conteudo } = montarConteudoAtividade(entrada(x));
  estatico(createElement(AtividadeDocumento, {
    empresa: { nome: "Polar Clima Ltda", cnpj: "11.222.333/0001-81" }, os: { numero: "OS-4471", criadoEm: "2026-12-01T12:00:00Z", cliente: { ...CLIENTE, ...x.cliente }, unidade: { nome: "Bloco Sul" } },
    atividade: { ...ATIVIDADE, tipoOs: { nome: "Vistoria técnica" } }, equipamentos: blocos, numero: "REL-31", conteudo, verificacao: { codigo: "4F2A-91C3" },
  }));
}

describe("relatório de vistoria", () => {
  it("título pelo tipo, CNPJ, a localização com o endereço dela e as horas reais", () => {
    documento();
    const t = texto();
    expect(t).toContain("RELATÓRIO DE VISTORIA");
    expect(t).not.toContain("RELATÓRIO DE ATIVIDADE");
    expect(t).toMatch(/CNPJ/);
    expect($("[data-localizacao]")!.textContent).toContain("Av. da Localização");
    expect($("[data-localizacao]")!.textContent).not.toContain("Rua do Cliente");
    const horas = Object.fromEntries($$("[data-hora]").map((h) => [h.dataset.hora, h.textContent!.replace(h.dataset.hora!, "")]));
    expect(horas).toEqual({ OS: "OS-4471", Data: "05/12/2026", Chegada: "09:02", "Início": "09:10", Fim: "11:40", "Duração": "2 h 30 min" });
    expect(t).not.toContain("Agendada para");
  });

  it("cliente pessoa física: CPF", () => {
    documento({ cliente: { ...CLIENTE, cpfCnpj: "123.456.789-09" } });
    expect(texto()).toMatch(/CPF/);
    expect(texto()).not.toMatch(/CNPJ\b(?! 11)/);
  });

  it("resumo no topo: contagem sem zeros, escopo, quem acompanhou e a tabela que leva a cada equipamento", () => {
    documento();
    // a situação informada manda: o "Funcionando" com um item em atenção não conta como defeito
    expect($("[data-contagem]")!.textContent).toBe("2 equipamentos atendidos · 1 com defeito · 1 parado");
    expect($("[data-escopo]")!.textContent).toBe("Atendidos 2 de 8 equipamentos da localização");
    expect($("[data-acompanhante]")!.textContent).toContain("Marta Nunes (Zeladora)");
    const linhas = $$("[data-indice-equipamentos] [data-linha-resumo]");
    expect(linhas.map((l) => l.querySelector("a")!.getAttribute("href"))).toEqual(["#equipamento-1", "#equipamento-2"]);
    for (const l of linhas) expect($(`${l.querySelector("a")!.getAttribute("href")}`)).not.toBeNull();
    expect(linhas[1].textContent).toContain("Parado");
    expect(linhas[1].textContent).toContain("Troca do compressor");
    // o relato é o texto do técnico, nunca a descrição montada pela máquina
    expect($("[data-relato-tecnico]")!.textContent).toBe("Dois equipamentos da ala sul com problema.");
    expect(texto()).not.toContain("2 equipamentos, 0 fotos");
    expect(texto()).not.toContain("Descrição da atividade");
  });

  it("sem as etiquetas de contagem do checklist; situação, QR e 'Precisa' no bloco; resumo de defeitos", () => {
    documento();
    expect($("[data-resumo-checklist]")).toBeNull();
    expect(texto()).not.toMatch(/\b0 OK\b/);
    expect($("[data-equipamento='1'] [data-qr]")!.textContent).toBe("QR QR-7781");
    expect($("[data-equipamento='2'] [data-situacao]")!.textContent).toBe("Parado");
    expect($("[data-equipamento='2'] [data-necessidade]")!.textContent).toContain("Troca do compressor");
    expect($$("[data-secao-atividade='vistoriaDefeitos'] [data-defeito]").map((d) => d.dataset.defeito)).toEqual(["2"]);
  });

  it("conclusão e próximo passo do escritório; código de verificação no rodapé", () => {
    documento();
    expect($("[data-conclusao]")!.textContent).toBe("A ala sul precisa de reparo.");
    expect($("[data-proximo-passo]")!.textContent).toContain("Orçamento até 20/12.");
    expect($("[data-codigo-verificacao]")!.textContent).toContain("4F2A-91C3");
  });

  it("seções desligadas na configuração não saem", () => {
    const config = { ...CONFIG_RELATORIO_PADRAO, situacaoEquipamento: { ativo: false, cliente: true }, acompanhante: { ativo: false, cliente: true }, conclusao: { ativo: false, cliente: true } };
    documento({ config });
    expect($("[data-situacao]")).toBeNull();
    expect($("[data-acompanhante]")).toBeNull();
    expect($("[data-conclusao]")).toBeNull();
  });
});

describe("relatório de higienização", () => {
  it("produto com fabricante e registro, e o método (o padrão da empresa completa o que a OS não informou)", () => {
    documento({
      tipoOs: { nome: "Higienização", modeloRelatorio: "HIGIENIZACAO" },
      atividade: { ...ATIVIDADE, higienizacaoProduto: "Bactericida Fictício" },
      higienizacaoPadrao: { produto: "Outro", fabricante: "Química Exemplo", registro: "MS 0.0000.0000", metodo: "Pulverização e enxágue." },
    });
    expect(texto()).toContain("RELATÓRIO DE HIGIENIZAÇÃO");
    const p = $("[data-higienizacao-produto]")!.textContent!;
    expect(p).toContain("Bactericida Fictício");
    expect(p).toContain("Fabricante: Química Exemplo");
    expect(p).toContain("Registro: MS 0.0000.0000");
    expect($("[data-higienizacao-metodo]")!.textContent).toContain("Pulverização e enxágue.");
    expect($("[data-secao-atividade='vistoriaDefeitos']")).toBeNull();
    // fora da vistoria, as etiquetas voltam (só as que não são zero)
    expect($("[data-resumo-checklist]")!.textContent).toBe("1 Atenção");
  });
});

describe("rodapé do link", () => {
  it("a entrada para o portal do cliente só quando há portal", () => {
    estatico(createElement(AcoesRelatorioAtividade, { pdf: "/relatorio/atividade/a1/pdf?t=T", portal: "/portal" }));
    expect($("[data-entrar-portal]")!.getAttribute("href")).toBe("/portal");
    estatico(createElement(AcoesRelatorioAtividade, { pdf: "/relatorio/atividade/a1/pdf?t=T" }));
    expect($("[data-entrar-portal]")).toBeNull();
  });
});

describe("OS › Relatórios: o editor do conteúdo", () => {
  it("abre, mostra o que está gravado, e salva quem acompanhou, a situação e a conclusão", async () => {
    const { ConteudoRelatorioAtividade } = await import("@/components/os/conteudo-relatorio-atividade");
    const gravado = {
      acompanhanteNome: null, acompanhanteFuncao: null, relatorioConclusao: null, relatorioProximoPasso: null,
      higienizacaoProduto: null, higienizacaoFabricante: null, higienizacaoRegistro: null, higienizacaoMetodo: null, modelo: "HIGIENIZACAO",
      higienizacaoPadrao: { produto: "Padrão da empresa", fabricante: null, registro: null, metodo: null },
      equipamentos: [{ equipamentoId: "eq1", titulo: "Split sala 1", ambiente: "Sala 1", situacao: null, necessidade: null }],
    };
    const chamadas: { url: string; metodo: string; corpo: any }[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      const corpo = init?.body ? JSON.parse(String(init.body)) : null;
      chamadas.push({ url, metodo: init?.method ?? "GET", corpo });
      return new Response(JSON.stringify(corpo ? { ...gravado, ...corpo, equipamentos: gravado.equipamentos } : gravado), { status: 200 });
    }));
    await montar(createElement(ConteudoRelatorioAtividade, { osId: "os1", atividadeId: "a1" }));
    await act(async () => { $("[data-editar-conteudo-relatorio]")!.click(); });
    const modal = () => document.querySelector<HTMLElement>("[data-modal-conteudo-relatorio]")!;
    expect(modal()).not.toBeNull();
    expect(modal().querySelector<HTMLInputElement>("[data-higienizacao-atividade] input")!.placeholder).toBe("Padrão da empresa");
    const digitar = async (e: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, v: string) => {
      const proto = e instanceof HTMLSelectElement ? HTMLSelectElement.prototype : e instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      await act(async () => { Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(e, v); e.dispatchEvent(new Event(e instanceof HTMLSelectElement ? "change" : "input", { bubbles: true })); });
    };
    await digitar(modal().querySelector("[data-campo='acompanhanteNome']")!, "Marta Nunes");
    await digitar(modal().querySelector("[data-situacao-equipamento='eq1'] select")!, "PARADO");
    await digitar(modal().querySelector("[data-campo='relatorioConclusao']")!, "Precisa de reparo.");
    await act(async () => { modal().querySelector<HTMLButtonElement>("[data-salvar-conteudo-relatorio]")!.click(); });
    const put = chamadas.find((c) => c.metodo === "PUT")!;
    expect(put.url).toBe("/api/ordens/os1/atividades/a1/relatorio-conteudo");
    expect(put.corpo).toMatchObject({ acompanhanteNome: "Marta Nunes", relatorioConclusao: "Precisa de reparo.", equipamentos: [{ equipamentoId: "eq1", situacao: "PARADO", necessidade: null }] });
    expect(document.querySelector("[data-conteudo-salvo]")).not.toBeNull();
  });
});

describe("Conferir e enviar: o texto do técnico corrigível, com o original guardado", () => {
  const digitar = async (e: HTMLTextAreaElement, v: string) => {
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(e, v); e.dispatchEvent(new Event("input", { bubbles: true })); });
  };
  async function texto(role: "ADMIN" | "OPERADOR", gravado: Record<string, unknown>) {
    const { TextoTecnicoConferir } = await import("@/components/os/texto-tecnico-conferir");
    const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
    const { permissoesVazias } = await import("@/lib/permissoes");
    const chamadas: { metodo: string; corpo: any }[] = [];
    let atual: Record<string, unknown> = { observacao: "Feito a limpeza dos split.", relatorioTexto: null, relatorioTextoPor: null, relatorioTextoEm: null, ...gravado };
    vi.stubGlobal("fetch", vi.fn(async (_u: string, init?: RequestInit) => {
      const corpo = init?.body ? JSON.parse(String(init.body)) : null;
      chamadas.push({ metodo: init?.method ?? "GET", corpo });
      if (corpo) atual = { ...atual, ...(corpo.relatorioTexto ? { relatorioTexto: corpo.relatorioTexto, relatorioTextoPor: "Ana", relatorioTextoEm: "2026-12-05T15:00:00Z" } : { relatorioTexto: null, relatorioTextoPor: null, relatorioTextoEm: null }) };
      return new Response(JSON.stringify(atual), { status: 200 });
    }));
    const onSalvo = vi.fn();
    await montar(createElement(PermissoesProvider, { role, permissoes: permissoesVazias(), usuarioId: "u1", empresaId: "e1" } as never,
      createElement(TextoTecnicoConferir, { osId: "os1", atividadeId: "a1", onSalvo })));
    return { chamadas, onSalvo };
  }

  it("mostra o texto, corrige, salva e recarrega a prévia; o original fica à vista e dá para voltar a ele", async () => {
    const { chamadas, onSalvo } = await texto("ADMIN", {});
    expect($("[data-texto-atual]")!.textContent).toBe("Feito a limpeza dos split.");
    expect($("[data-texto-correcao]")).toBeNull();
    await act(async () => { $("[data-corrigir-texto]")!.click(); });
    await digitar($("[data-texto-corrigido]") as HTMLTextAreaElement, "Feita a limpeza dos splits.");
    await act(async () => { $("[data-salvar-texto]")!.click(); });
    expect(chamadas.at(-1)).toEqual({ metodo: "PUT", corpo: { relatorioTexto: "Feita a limpeza dos splits." } });
    expect(onSalvo).toHaveBeenCalledTimes(1);
    expect($("[data-texto-atual]")!.textContent).toBe("Feita a limpeza dos splits.");
    expect($("[data-texto-correcao]")!.textContent).toContain("Corrigido por Ana");
    await act(async () => { $("[data-ver-original]")!.click(); });
    expect($("[data-texto-original]")!.textContent).toBe("Feito a limpeza dos split.");
    await act(async () => { $("[data-voltar-original]")!.click(); });
    expect(chamadas.at(-1)).toEqual({ metodo: "PUT", corpo: { relatorioTexto: null } });
    expect($("[data-texto-atual]")!.textContent).toBe("Feito a limpeza dos split.");
    expect($("[data-texto-correcao]")).toBeNull();
  });

  it("sem OS › Editar: vê o texto e o original, sem corrigir nem voltar", async () => {
    await texto("OPERADOR", { relatorioTexto: "Texto corrigido.", relatorioTextoPor: "Ana", relatorioTextoEm: "2026-12-05T15:00:00Z" });
    expect($("[data-texto-atual]")!.textContent).toBe("Texto corrigido.");
    expect($("[data-corrigir-texto]")).toBeNull();
    expect($("[data-voltar-original]")).toBeNull();
    expect($("[data-ver-original]")).not.toBeNull();
  });
});

describe("Configurações › Impressão da OS: relatório da atividade por tipo de OS", () => {
  it("o modelo de cada tipo, as seções por modelo e o padrão da higienização vão no mesmo salvar", async () => {
    const { ImpressaoOsClient } = await import("@/components/config/impressao-os-client");
    let corpo: any = null;
    vi.stubGlobal("fetch", vi.fn(async (_u: string, init?: RequestInit) => { corpo = JSON.parse(String(init!.body)); return new Response("{}", { status: 200 }); }));
    await montar(createElement(ImpressaoOsClient, {
      inicial: CONFIG_RELATORIO_PADRAO, podeEditar: true,
      tiposOs: [{ id: "t1", nome: "Vistoria técnica", modeloRelatorio: null }, { id: "t2", nome: "Higienização", modeloRelatorio: "HIGIENIZACAO" }],
      higienizacaoInicial: { produto: null, fabricante: null, registro: null, metodo: null },
    }));
    expect($$("[data-grupo-secoes]").map((g) => g.dataset.grupoSecoes)).toEqual(["todos", "VISTORIA", "HIGIENIZACAO"]);
    expect($$("[data-secao-atividade]").map((s) => s.dataset.secaoAtividade)).toEqual(["situacaoEquipamento", "acompanhante", "conclusao", "vistoriaDefeitos", "higienizacaoProduto", "higienizacaoMetodo"]);
    // o contador das seções da OS não muda com as seções novas
    expect($("[data-conta='cliente']")!.textContent).toBe("10");
    const sel = $("[data-tipo-os='t1'] select") as HTMLSelectElement;
    expect([...sel.options].map((o) => o.textContent)).toEqual(["Padrão", "Vistoria", "Higienização"]);
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(sel, "VISTORIA"); sel.dispatchEvent(new Event("change", { bubbles: true })); });
    await act(async () => { $("[data-secao-atividade='vistoriaDefeitos'] [role='switch'], [data-secao-atividade='vistoriaDefeitos'] input")!.click(); });
    const prod = $("[data-higienizacao-padrao] input") as HTMLInputElement;
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(prod, "Bactericida Fictício"); prod.dispatchEvent(new Event("input", { bubbles: true })); });
    await act(async () => { [...el.querySelectorAll("button")].find((b) => b.textContent === "Salvar")!.click(); });
    expect(corpo.modelosPorTipo).toEqual({ t1: "VISTORIA", t2: "HIGIENIZACAO" });
    expect(corpo.vistoriaDefeitos).toEqual({ ativo: false, cliente: true });
    expect(corpo.higienizacao).toMatchObject({ produto: "Bactericida Fictício" });
  });

  it("sem os tipos (tela antiga), o corpo do salvar não muda", async () => {
    const { ImpressaoOsClient } = await import("@/components/config/impressao-os-client");
    let corpo: any = null;
    vi.stubGlobal("fetch", vi.fn(async (_u: string, init?: RequestInit) => { corpo = JSON.parse(String(init!.body)); return new Response("{}", { status: 200 }); }));
    await montar(createElement(ImpressaoOsClient, { inicial: CONFIG_RELATORIO_PADRAO, podeEditar: true }));
    expect($("[data-relatorio-atividade-tipos]")).toBeNull();
    await act(async () => { [...el.querySelectorAll("button")].find((b) => b.textContent === "Salvar")!.click(); });
    expect("modelosPorTipo" in corpo).toBe(false);
    expect("higienizacao" in corpo).toBe(false);
  });
});
