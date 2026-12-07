// @vitest-environment happy-dom
/**
 * Varredura do app (g2: a tela da OS e o Concluir). O atendido com pendência (g2-01 a g2-03): o que falta já era
 * calculado e não aparecia — agora aparece no chip, na linha da aba e o Próximo não aponta para ele. A regra do que
 * conta como concluído não muda.
 */
import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { proximoEquipamento, sobraAFazer, equipamentosAFazer } from "@/lib/tecnico/offline/estado";
import { estadoAoLadoDaFalta, estadoDoEquipamento, faltaNoAtendido, faltasEmLinhas } from "@/lib/tecnico/estado-do-equipamento";
import { contarAndamento } from "@/lib/tecnico/topo-os";
import type { EquipamentoTela, ExecucaoTela } from "@/lib/tecnico/offline/tipos";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const info = (id: string, ambiente: string) => ({
  id, titulo: `Split ${ambiente}`, descricao: "Split — 12.000 BTU/h", tag: null, local: null, marca: "LG", setor: "Bloco A", ambiente,
});
const SEM_FALTA = { semResposta: [], semFoto: [], semObservacao: [], formulario: null };
const equip = (id: string, ambiente: string, e: Partial<EquipamentoTela> = {}) =>
  ({ vinculoId: id, feito: false, completo: false, observacao: null, equipamento: info(id, ambiente), itens: [], respostas: {}, fotos: [], formulario: null, faltas: SEM_FALTA, ...e }) as unknown as EquipamentoTela;
const ITEM = { texto: "Dreno desobstruído", ativo: true, tipoResposta: "OK_ATENCAO", grandeza: null };
/** A Sala 101 da demo: atendida, marcada Normal, mas falta a foto de um item (Falta 1) e as fotos mínimas */
const sala101 = equip("s101", "Sala 101", {
  feito: true, completo: false, itens: [ITEM] as never, faltas: { ...SEM_FALTA, semFoto: ["Dreno desobstruído"] } as never,
  fotosFaltam: { antes: { tem: 0, minimo: 1 }, depois: { tem: 0, minimo: 1 } },
});
const sala102 = equip("s102", "Sala 102");
const sala103 = equip("s103", "Sala 103", { feito: true, completo: true });
const x = { equipamentos: [sala101, sala102, sala103] } as unknown as ExecucaoTela;

describe("g2-01: o chip diz o que falta no atendido", () => {
  it("as duas faltas já calculadas (o checklist e as fotos mínimas); a regra do 'Feito' não muda", () => {
    expect(estadoDoEquipamento(sala101)).toBe("andamento");
    expect(faltaNoAtendido(sala101)).toEqual(["Falta 1", "Sem foto de antes e de depois"]);
    // a fazer, não atendido e feito: nada a mostrar
    expect(faltaNoAtendido(sala102)).toEqual([]);
    expect(faltaNoAtendido(equip("n", "Sala 9", { observacao: "trancada" }))).toEqual([]);
    expect(faltaNoAtendido(sala103)).toEqual([]);
    // só as fotos mínimas
    expect(faltaNoAtendido(equip("f", "Sala 8", { feito: true, completo: true, fotosFaltam: { antes: { tem: 0, minimo: 1 }, depois: { tem: 1, minimo: 1 } } }))).toEqual(["Sem foto de antes"]);
  });

  it("nas listas do Concluir o que falta vem em linhas: sem o chip 'Em andamento'; os outros estados ficam", () => {
    expect(estadoAoLadoDaFalta(sala101)).toBeNull();
    expect(estadoAoLadoDaFalta(sala102)).toBe("a-fazer");
    expect(estadoAoLadoDaFalta(sala103)).toBe("feito");
    expect(estadoAoLadoDaFalta(equip("n", "Sala 9", { observacao: "trancada" }))).toBe("nao-atendido");
  });

  it("g2-54: o endereço da próxima parada sem travessão", async () => {
    const { enderecoSemTravessao } = await import("@/components/tecnico/proxima-parada");
    expect(enderecoSemTravessao("Av. Paulista, 1000 — Bela Vista, São Paulo/SP")).toBe("Av. Paulista, 1000, Bela Vista, São Paulo/SP");
    expect(enderecoSemTravessao("Rua Exemplo, 1")).toBe("Rua Exemplo, 1");
  });

  let root: Root | undefined; let caixa: HTMLDivElement | undefined;
  afterEach(() => { if (root) act(() => root!.unmount()); caixa?.remove(); root = undefined; });

  it("no cartão: a primeira falta no chip (neutro, no lugar de 'Em andamento'), a outra numa linha; Atenção fica no chip", async () => {
    const { MioloEquipamento } = await import("@/components/tecnico/cartao-equipamento");
    caixa = document.body.appendChild(document.createElement("div")); root = createRoot(caixa);
    await act(async () => {
      root!.render(createElement("div", null,
        createElement("div", { "data-caso": "andamento" }, createElement(MioloEquipamento, { equipamento: sala101.equipamento, estado: "andamento", falta: faltaNoAtendido(sala101) })),
        createElement("div", { "data-caso": "atencao" }, createElement(MioloEquipamento, { equipamento: sala101.equipamento, estado: "atencao", falta: ["Falta 1"] })),
        createElement("div", { "data-caso": "feito" }, createElement(MioloEquipamento, { equipamento: sala103.equipamento, estado: "feito", falta: [] }))));
    });
    const caso = (k: string) => document.querySelector(`[data-caso=${k}]`)!;
    const chip = caso("andamento").querySelector("[data-chip-estado]")!;
    expect(chip.getAttribute("data-chip-estado")).toBe("pendente");
    expect(chip.textContent).toBe("Falta 1");
    expect(chip.className).toContain("bg-surface-alt");
    expect(chip.className).not.toMatch(/acento|atencao|atrasado|ok-/);
    expect([...caso("andamento").querySelectorAll("[data-falta-equip]")].map((e) => e.textContent)).toEqual(["Sem foto de antes e de depois"]);
    expect(caso("atencao").querySelector("[data-chip-estado]")!.textContent).toBe("Atenção");
    expect([...caso("atencao").querySelectorAll("[data-falta-equip]")].map((e) => e.textContent)).toEqual(["Falta 1"]);
    expect(caso("feito").querySelector("[data-chip-estado]")!.textContent).toBe("Feito");
    expect(caso("feito").querySelector("[data-falta-equip]")).toBeNull();
    // g2-09: o QR/TAG é código, sem tabular-nums
    expect(document.body.innerHTML).not.toContain("tabular-nums");
  });
});

describe("g2-02: o contador continua só com o completo; o atendido com pendência conta à parte", () => {
  it("0 de 3 completos com a Sala 101 atendida: 1 com pendência", () => {
    expect(contarAndamento([sala101, sala102])).toEqual({ comecados: 1, completos: 0, comPendencia: 1 });
    expect(contarAndamento(x.equipamentos)).toEqual({ comecados: 2, completos: 1, comPendencia: 1 });
  });
});

describe("g2-06/g2-07: o topo e o (i) não repetem o título", () => {
  it("mesmoTexto ignora caixa, acento, pontuação e espaços", async () => {
    const { mesmoTexto } = await import("@/components/tecnico/os-moldura");
    expect(mesmoTexto("Preventiva do Bloco A", "preventiva do bloco a.")).toBe(true);
    expect(mesmoTexto("Manutenção  Preventiva", "Manutencao preventiva")).toBe(true);
    expect(mesmoTexto("Preventiva do Bloco A", "Manutenção Preventiva")).toBe(false);
    expect(mesmoTexto("", "")).toBe(false);
    expect(mesmoTexto(null, undefined)).toBe(false);
  });
});

describe("g2-03: o Próximo da OS aponta para o que ainda não foi atendido", () => {
  it("na OS: a Sala 102 (não a 101, já atendida); sem intocado, nenhum (o Concluir lista o que falta)", () => {
    expect(proximoEquipamento(x, null)).toBe("s102");
    const soPendente = { equipamentos: [sala101, sala103] } as unknown as ExecucaoTela;
    expect(proximoEquipamento(soPendente, null)).toBeNull();
    // a regra do "a fazer" (Faltam N, sobra a fazer) não muda: a 101 continua a fazer
    expect(equipamentosAFazer(soPendente).map((e) => e.equipamento.id)).toEqual(["s101"]);
    expect(sobraAFazer(soPendente, "s103")).toBe(true);
  });
  it("no equipamento: primeiro o intocado; sem ele, o atendido incompleto, como antes", () => {
    expect(proximoEquipamento(x, "s103")).toBe("s101"); // nada depois da 103: volta ao atendido incompleto
    const comDepois = { equipamentos: [equip("s100", "Sala 100", { feito: true, completo: true }), sala101, sala102] } as unknown as ExecucaoTela;
    expect(proximoEquipamento(comDepois, "s100")).toBe("s102");
    const soAtendido = { equipamentos: [equip("s100", "Sala 100", { feito: true, completo: true }), sala101] } as unknown as ExecucaoTela;
    expect(proximoEquipamento(soAtendido, "s100")).toBe("s101");
  });
});

describe("Concluir (g2-40, g2-45, g2-68, g2-70, g2-48)", () => {
  it("g2-40: o que falta, um item por linha, com o texto do escritório parte a parte", () => {
    expect(faltasEmLinhas({
      semResposta: ["Pressão"], semFoto: ["Dreno desobstruído"], semObservacao: ["Ruído"], formulario: { nome: "Vistoria", campos: ["Nota"] }, situacao: ["descricao"],
    })).toEqual(["1 item sem resposta (“Pressão”)", "Foto em “Dreno desobstruído”", "Observação em “Ruído”", "Formulário “Vistoria”: “Nota”", "O que está acontecendo"]);
    expect(faltasEmLinhas({ semResposta: [], semFoto: [], semObservacao: [], formulario: null, situacao: [] })).toEqual([]);
  });
  it("g2-45: os horários numa linha; g2-68 e g2-70: os textos curtos", async () => {
    const { textoHorariosConclusao, MSG_IDENTIFICAR_FOTOS, textoFotosSemEquipamento, MSG_FALTA_RESUMO, MSG_TRAVA_MATERIAIS_NO_PASSO, MSG_MOTIVO_NA_FILA, TITULO_FALTA_PARA_CONCLUIR } = await import("@/components/tecnico/execucao");
    expect(textoHorariosConclusao({ inicio: "17:15", termino: "17:56", duracao: "41 min" })).toBe("17:15–17:56 · 41 min");
    expect(textoHorariosConclusao({ inicio: null, termino: "17:56", duracao: null })).toBe("17:56");
    expect(MSG_IDENTIFICAR_FOTOS).toBe("Fotos sem equipamento: identifique antes de concluir.");
    expect(textoFotosSemEquipamento(1)).toBe("1 foto sem equipamento.");
    expect(textoFotosSemEquipamento(3)).toBe("3 fotos sem equipamento.");
    expect(MSG_FALTA_RESUMO).toBe("Escreva o resumo.");
    expect(MSG_TRAVA_MATERIAIS_NO_PASSO).toBe("Confirme os materiais ou toque em Não usei material.");
    expect(MSG_MOTIVO_NA_FILA).toMatch(/^Mínimo de \d+ caracteres\.$/);
    expect(TITULO_FALTA_PARA_CONCLUIR).toBe("Falta para concluir");
  });
  it("g2-55 e g2-58: a hora curta do comentário e o (i) curto", async () => {
    const { quandoCurto, DICA_COMENTARIOS, ROTULO_ABRIR_CHAT } = await import("@/components/tecnico/comentarios");
    const agora = new Date("2026-12-07T19:30:00Z").getTime(); // 16:30 em Brasília
    expect(quandoCurto("2026-12-07T19:27:00Z", agora)).toBe("16:27");
    expect(quandoCurto("2026-12-05T19:27:00Z", agora)).toBe("05/12 16:27");
    expect(DICA_COMENTARIOS).toBe("Só o escritório vê. O cliente não vê.");
    expect(ROTULO_ABRIR_CHAT).toBe("Abrir o Chat");
  });
  it("g2-66: as fotos do grupo em frase curta", async () => {
    const { textoFotosDoGrupo } = await import("@/components/tecnico/conferencia-rapida");
    expect(textoFotosDoGrupo({ antes: 2, depois: 0 })).toBe("2 fotos de antes");
    expect(textoFotosDoGrupo({ antes: 0, depois: 1 })).toBe("1 foto de depois");
    expect(textoFotosDoGrupo({ antes: 3, depois: 1 })).toBe("4 fotos: 3 de antes e 1 de depois");
  });
  it("g2-49 a g2-53 e g2-61: os textos curtos", async () => {
    const a = await import("@/components/tecnico/aceite-cliente");
    expect([a.MSG_ACEITE_SEM_SINAL, a.MSG_ACEITE_SEM_CANAL, a.ROTULO_ENVIANDO_GRAVACOES]).toEqual(["Sem sinal: envie o link depois.", "Cliente sem WhatsApp ou e-mail. Fica pendente no portal.", "Enviando gravações…"]);
    const { ROTULO_RELATORIO_AGUARDANDO } = await import("@/components/tecnico/relatorio-cliente");
    expect(ROTULO_RELATORIO_AGUARDANDO).toBe("Aguardando sinal"); // o texto do g4-45, já na master
    const s = await import("@/lib/tecnico/somente-leitura");
    expect(s.MSG_CANCELADA).toBe("Cancelada pelo escritório.");
    const v = await import("@/components/tecnico/aviso-cliente");
    expect(v.MSG_AVISO_PENDENTE).toBe("Sem sinal: aviso pendente.");
    expect(v.ROTULO_AVISAR_WHATSAPP).toEqual({ A_CAMINHO: "Avisar que estou a caminho", CHEGOU: "Avisar que cheguei" });
  });
  it("g2-48: um toast só no orçamento", async () => {
    const o = await import("@/components/tecnico/precisa-orcamento");
    expect([o.MSG_ORCAMENTO_MARCADO, o.MSG_ORCAMENTO_DESMARCADO, o.MSG_ORCAMENTO_SEM_SINAL]).toEqual(["Precisa de orçamento: marcado.", "Pedido de orçamento desmarcado.", "Sobe quando houver sinal."]);
  });
});
