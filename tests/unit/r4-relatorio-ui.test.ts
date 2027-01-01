// @vitest-environment happy-dom
/**
 * R4 (teste de campo 05/12): o relatório da atividade na TELA, num DOM de verdade (dados fictícios):
 *  - título pelo tipo ("RELATÓRIO DE VISTORIA"), CNPJ ou CPF conforme o caso, a LOCALIZAÇÃO com o endereço dela;
 *  - horas reais (chegada, início, fim, duração) e nada de hora agendada como início;
 *  - resumo no topo: totais sem zeros, escopo, quem acompanhou, a tabela por equipamento (com defeito primeiro, por
 *    setor) que é o índice (link para cada bloco); no fim, só a observação geral do técnico;
 *  - o cabeçalho do bloco: miniatura (foto do cadastro ou ícone), a sala, o setor, a identificação e a situação;
 *    sem as etiquetas "0 OK / 1 Atenção";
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

vi.mock("next/navigation", async (original) => ({ ...(await original<typeof import("next/navigation")>()), useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }) }));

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
/** O texto que se lê: sem a folha de estilo do pé da impressão */
const texto = () => {
  const visivel = el.cloneNode(true) as HTMLElement;
  visivel.querySelectorAll("style").forEach((e) => e.remove());
  return (visivel.textContent ?? "").replace(/\s+/g, " ");
};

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
    // REL-4453: o tempo em serviço (descontadas as pausas), nunca "Duração" entre o início e o fim
    expect(horas).toEqual({ OS: "OS-4471", Data: "05/12/2026", Chegada: "09:02", "Início": "09:10", Fim: "11:40", "Tempo em serviço": "2 h 30 min" });
    expect(t).not.toContain("Agendada para");
  });

  it("cliente pessoa física: CPF", () => {
    documento({ cliente: { ...CLIENTE, cpfCnpj: "123.456.789-09" } });
    expect(texto()).toMatch(/CPF/);
    // o único CNPJ é o da empresa: no cabeçalho e no rodapé de cada página impressa (o CSS da página usa \a0)
    expect(texto()).not.toMatch(/CNPJ(?!(?:\s|\\a0 )11\.222)/);
  });

  it("resumo no topo: totais, escopo e a tabela numerada (com defeito primeiro) que leva a cada equipamento; quem acompanhou na execução", () => {
    documento();
    // a situação informada manda: o "Normal" com um item em atenção não conta como defeito
    expect($("[data-contagem]")!.textContent).toBe("2 equipamentos vistoriados · 1 parado");
    expect($("[data-escopo]")!.textContent).toBe("Atendidos 2 de 8 equipamentos do local");
    // REL-4453: quem acompanhou vai na "Execução técnica", com o serviço e a equipe
    expect($("[data-resumo-topo] [data-acompanhante]")).toBeNull();
    expect($("[data-execucao='acompanhante']")!.textContent).toContain("Marta Nunes, Zeladora");
    expect($("[data-execucao='servico']")!.textContent).toContain("Vistoria técnica · Vistoria ala sul");
    expect($("[data-execucao='equipe']")!.textContent).toContain("Rafael Moura");
    // o título e o tipo não se repetem embaixo
    expect($("[data-execucao-tecnica] h3")).toBeNull();
    expect($("[data-tecnicos-relatorio]")).toBeNull();
    const linhas = $$("[data-indice-equipamentos] [data-linha-resumo]");
    expect(linhas.map((l) => l.querySelector("a")!.getAttribute("href"))).toEqual(["#equipamento-2", "#equipamento-1"]);
    // numerada: o mesmo número na tabela e no cartão do equipamento
    expect(linhas.map((l) => l.querySelector("[data-numero-equipamento]")!.textContent)).toEqual(["1", "2"]);
    expect($("[data-equipamento='2'] [data-numero-equipamento]")!.textContent).toBe("1");
    expect($("[data-equipamento='1'] [data-numero-equipamento]")!.textContent).toBe("2");
    for (const l of linhas) expect($(`${l.querySelector("a")!.getAttribute("href")}`)).not.toBeNull();
    expect(linhas.map((l) => l.querySelector("[data-sala]")!.textContent)).toEqual(["Sala 2", "Sala 1"]);
    expect(linhas[0].querySelector("[data-equipamento-resumo]")!.textContent).toBe("Split sala 2 · Agratto · TAG AC-02");
    expect(linhas[0].querySelector("[data-situacao]")!.textContent).toBe("Parado");
    expect(linhas[0].querySelector("[data-precisa]")!.textContent).toBe("Precisa: Troca do compressor");
    expect(linhas[1].querySelector("[data-situacao]")!.textContent).toBe("Normal");
    // o que foi encontrado: o texto do técnico, sem o nome do item na frente
    expect(linhas[1].querySelector("[data-encontrado]")!.textContent).toBe("entupido");
    // um setor só: sem título de setor
    expect($("[data-setor-grupo]")).toBeNull();
    // no fim, só a observação geral do técnico; nada da descrição montada pela máquina
    expect($("[data-resumo-topo] [data-observacao-tecnico]")).toBeNull();
    expect($("[data-execucao-com-fecho] [data-observacao-tecnico]")!.textContent).toContain("Dois equipamentos da ala sul com problema.");
    expect($("[data-relato-tecnico]")).toBeNull();
    expect(texto()).not.toContain("2 equipamentos, 0 fotos");
    expect(texto()).not.toContain("Descrição da atividade");
  });

  it("com mais de um setor, a tabela sai por setor (com o título do setor) e a linha não repete o setor", () => {
    documento({ blocos: [
      bloco("1", { local: { principal: "Sala 1", complemento: "Bloco A", unidade: null } }),
      bloco("2", { local: { principal: "Sala 2", complemento: "Bloco B", unidade: null }, situacao: "PARADO" }),
    ] });
    expect($$("[data-setor-grupo]").map((s) => s.textContent)).toEqual(["Bloco B", "Bloco A"]);
    expect($("[data-linha-resumo] [data-setor]")).toBeNull();
  });

  it("o cartão do equipamento: número, miniatura, a sala e o setor; nada do que a tabela já diz (identificação, situação, precisa)", () => {
    documento({ blocos: [
      bloco("1", { situacao: "FUNCIONANDO", qr: "QR-7781", icone: "cassete", local: { principal: "Sala diretoria", complemento: "Bloco administrativo", unidade: "Escola Exemplo" } }),
      bloco("2", { situacao: "PARADO", necessidade: "Troca do compressor", fotoCadastro: { url: "/foto/eq.2?tam=mini", legenda: "Foto do cadastro", ref: "eq:2" } }),
    ] });
    expect($("[data-resumo-checklist]")).toBeNull();
    expect(texto()).not.toMatch(/\b0 OK\b/);
    const c1 = $("[data-equipamento='1'] [data-cabecalho-equipamento]")!;
    expect(c1.querySelector("[data-sala]")!.textContent).toBe("Sala diretoria");
    expect(c1.querySelector("[data-setor]")!.textContent).toBe("Bloco administrativo");
    expect(c1.querySelector("[data-identificacao]")).toBeNull();
    expect(c1.querySelector("[data-situacao]")).toBeNull();
    expect(c1.querySelector("[data-miniatura='icone'] [data-icone-equipamento='cassete']")).not.toBeNull();
    expect(c1.textContent).not.toContain("Escola Exemplo");
    const c2 = $("[data-equipamento='2'] [data-cabecalho-equipamento]")!;
    expect(c2.querySelector("[data-miniatura='foto']")!.getAttribute("src")).toBe("/foto/eq.2?tam=mini");
    expect(c2.querySelector("[data-situacao]")).toBeNull();
    expect($("[data-equipamento='2'] [data-necessidade]")).toBeNull();
    // o que precisa e a situação ficam na tabela
    expect($("[data-linha-resumo='2'] [data-precisa]")!.textContent).toContain("Troca do compressor");
    // a volta para o resumo (some na impressão)
    expect($("[data-equipamento='2'] [data-voltar-resumo]")!.getAttribute("href")).toBe("#resumo");
    expect($("#resumo")).not.toBeNull();
    expect($("[data-secao-atividade='vistoriaDefeitos']")).toBeNull();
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
    // R12 (REL-4453): o "Produto aplicado", cada campo com o rótulo dele
    expect($("[data-produto-aplicado]")!.textContent).toContain("Produto aplicado");
    expect($('[data-produto-campo="produto"]')!.textContent).toBe("ProdutoBactericida Fictício");
    expect($('[data-produto-campo="fabricante"]')!.textContent).toBe("FabricanteQuímica Exemplo");
    expect($('[data-produto-campo="registro"]')!.textContent).toBe("Registro na AnvisaMS 0.0000.0000");
    expect($("[data-higienizacao-metodo]")!.textContent).toContain("Pulverização e enxágue.");
    // em todo tipo de OS, o mesmo resumo e nenhuma etiqueta de contagem do checklist no bloco
    expect($("[data-contagem]")!.textContent).toBe("2 equipamentos higienizados · 1 parado");
    expect($("[data-resumo-checklist]")).toBeNull();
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

  it("salva só a situação que o escritório mexeu: a que o técnico marcou pelo app com o editor aberto não volta para trás", async () => {
    const { ConteudoRelatorioAtividade } = await import("@/components/os/conteudo-relatorio-atividade");
    const gravado = {
      acompanhanteNome: null, acompanhanteFuncao: null, relatorioConclusao: null, relatorioProximoPasso: null,
      higienizacaoProduto: null, higienizacaoFabricante: null, higienizacaoRegistro: null, higienizacaoMetodo: null, modelo: null,
      higienizacaoPadrao: { produto: null, fabricante: null, registro: null, metodo: null },
      equipamentos: [
        { equipamentoId: "eq1", titulo: "Split sala 1", ambiente: "Sala 1", situacao: "COM_RESTRICAO", necessidade: "limpar dreno" },
        { equipamentoId: "eq2", titulo: "Split sala 2", ambiente: "Sala 2", situacao: null, necessidade: null },
      ],
    };
    const puts: any[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === "PUT") puts.push(JSON.parse(String(init.body)));
      return new Response(JSON.stringify(gravado), { status: 200 });
    }));
    await montar(createElement(ConteudoRelatorioAtividade, { osId: "os1", atividadeId: "a1" }));
    await act(async () => { $("[data-editar-conteudo-relatorio]")!.click(); });
    const modal = () => document.querySelector<HTMLElement>("[data-modal-conteudo-relatorio]")!;
    const salvar = async () => { await act(async () => { modal().querySelector<HTMLButtonElement>("[data-salvar-conteudo-relatorio]")!.click(); }); };
    await salvar();
    expect(puts[0].equipamentos).toEqual([]);
    const select = modal().querySelector<HTMLSelectElement>("[data-situacao-equipamento='eq2'] select")!;
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(select, "PARADO"); select.dispatchEvent(new Event("change", { bubbles: true })); });
    await salvar();
    expect(puts[1].equipamentos).toEqual([{ equipamentoId: "eq2", situacao: "PARADO", necessidade: null }]);
  });
});

describe("Revisar e enviar: o texto do técnico corrigível, com o original guardado", () => {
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
    // R4 (revisão do Edione): o "Resumo de defeitos" da vistoria saiu; o resumo organizado vale para todo tipo de OS
    expect($$("[data-grupo-secoes]").map((g) => g.dataset.grupoSecoes)).toEqual(["todos", "HIGIENIZACAO"]);
    expect($$("[data-secao-atividade]").map((s) => s.dataset.secaoAtividade)).toEqual(["situacaoEquipamento", "fotoQuemAtendeu", "acompanhante", "conclusao", "higienizacaoProduto", "higienizacaoMetodo"]);
    // o contador das seções da OS não muda com as seções da atividade (parte 15: + "Valores", a linha de totais da OS)
    expect($("[data-conta-secoes]")!.textContent).toBe("11");
    const sel = $("[data-tipo-os='t1'] [aria-label^='Formato do relatório']") as HTMLSelectElement;
    expect([...sel.options].map((o) => o.textContent)).toEqual(["Padrão", "Vistoria", "Higienização", "Desinstalação"]);
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(sel, "VISTORIA"); sel.dispatchEvent(new Event("change", { bubbles: true })); });
    await act(async () => { $("[data-secao-atividade='acompanhante'] [role='switch'], [data-secao-atividade='acompanhante'] input")!.click(); });
    const prod = $("[data-higienizacao-padrao] input") as HTMLInputElement;
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(prod, "Bactericida Fictício"); prod.dispatchEvent(new Event("input", { bubbles: true })); });
    await act(async () => { [...el.querySelectorAll("button")].find((b) => b.textContent === "Salvar")!.click(); });
    expect(corpo.modelosPorTipo).toEqual({ t1: "VISTORIA", t2: "HIGIENIZACAO" });
    // relatório único (21/12): um interruptor só, que liga e desliga para todos
    expect(corpo.acompanhante).toEqual({ ativo: false, cliente: false });
    expect("vistoriaDefeitos" in corpo).toBe(false);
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
