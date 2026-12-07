/**
 * SEGUNDA RODADA DO APP, item 9 (A22+A33) — checklist e situação: as regras puras (aparelho, sem sinal).
 *  - a regra da empresa (obrigatória / opcional / desligada; foto do problema opcional / obrigatória), com o padrão de
 *    fábrica e a leitura tolerante do JSON;
 *  - o que falta na situação (escolher; em Atenção/Parado, o que está acontecendo — texto OU áudio; a foto do problema
 *    quando a empresa obriga), que entra no "Faltam N" do app e nunca no servidor;
 *  - "Tudo normal": marca os sem resposta, devolve quais (o Desfazer), e já marca Normal quando a situação é obrigatória;
 *  - o aviso discreto (Normal com Atenção no checklist) e o lembrete único da foto do problema;
 *  - as operações novas na fila: o áudio da situação (não trava, recusado não vale) e a foto do problema (não marca o
 *    atendido); o retrato antigo (sem as regras) continua como antes.
 */
import { describe, expect, it } from "vitest";
import {
  MODOS_FOTO_PROBLEMA, MODOS_SITUACAO, REGRAS_SITUACAO_PADRAO, REGRAS_SITUACAO_RETRATO_ANTIGO, lerRegrasSituacao,
  regrasSituacaoNoPadrao, regrasSituacaoSchema, type RegrasSituacao,
} from "@/lib/tecnico/regras-situacao";
import {
  MSG_LEMBRETE_FOTO_PROBLEMA, MSG_NORMAL_COM_ATENCAO, avisoNormalComAtencao, ehFotoProblema, faltasDaSituacao, lembrarFotoProblema,
  pedeDescricao, rotuloFaltaSituacao, situacaoDoTudoNormal, temAudioSituacao,
} from "@/lib/tecnico/situacao-equipamento";
import { completo, faltasEquipamento, textoFaltas, verificarConclusao, type EquipamentoParaPendencia } from "@/lib/execucao/pendencias";
import { contagemDoEquipamento } from "@/lib/tecnico/contagem-equipamento";
import { CONFIG_APP_PADRAO, configAppParaPayload, normalizarConfigApp } from "@/lib/tecnico/config-app";
import { operacaoSchema } from "@/lib/tecnico/sync";
import { fotoSchema } from "@/lib/execucao/acoes";
import { NAO_TRAVAM, esperaRecusada } from "@/lib/tecnico/offline/trava";
import { travaAtividade } from "@/lib/tecnico/offline/motor";
import { NAO_VALEM_RECUSADAS, estadoDaAtividade, recalcular, tudoNormalNoEquipamento } from "@/lib/tecnico/offline/estado";
import type { EquipamentoTela, ExecucaoTela, FotoTela, OperacaoFila, RetratoAtividade } from "@/lib/tecnico/offline/tipos";

const item = (id: string, texto: string, extra: Record<string, unknown> = {}) => ({
  id, texto, tipoResposta: "OK_ATENCAO_NA", unidade: null, ordem: 1, pedirFoto: false, pedirObservacao: false, ativo: true, grandeza: null, valorMin: null, valorMax: null, ...extra,
});
const resp = (status: string | null, extra: Record<string, unknown> = {}) => ({ status, observacao: null, valor: null, unidade: null, audio: false, audioId: null, ...extra });
const vazio = { semResposta: [], semFoto: [], semObservacao: [], formulario: null };
const fotoProblema: FotoTela = { id: "fp1", clientId: null, itemId: null, momento: null, problema: true } as FotoTela;
const fotoAntes: FotoTela = { id: "fa1", clientId: null, itemId: null, momento: "ANTES" } as FotoTela;
function equip(id: string, respostas: Record<string, unknown>, extra: Partial<EquipamentoTela> = {}): EquipamentoTela {
  return {
    vinculoId: `v-${id}`, feito: true, observacao: null,
    equipamento: { id, titulo: `Split ${id}`, descricao: "Split Hi-Wall", fabricante: "Marca Demo", tag: null, numeroSerie: null, local: "Sala 1", unidade: "Matriz", ativo: true, tipo: { id: "te1", nome: "Split" } },
    itens: [item("iFiltro", "Limpeza dos filtros"), item("iDreno", "Dreno e bandeja"), item("iTemp", "Temperatura de insuflamento", { tipoResposta: "MEDICAO", unidade: "°C", valorMin: 8, valorMax: 16 })] as never,
    respostas: respostas as never, fotos: [], formulario: null, faltas: vazio, completo: true, ...extra,
  };
}
const TUDO_OK = { iFiltro: resp("OK"), iDreno: resp("OK"), iTemp: resp(null, { valor: 12, unidade: "°C" }) };
const OBRIGATORIA: RegrasSituacao = { situacao: "OBRIGATORIA", fotoProblema: "OPCIONAL" };
const OPCIONAL: RegrasSituacao = { situacao: "OPCIONAL", fotoProblema: "OPCIONAL" };
const DESLIGADA: RegrasSituacao = { situacao: "DESLIGADA", fotoProblema: "OPCIONAL" };
const FOTO_OBRIGATORIA: RegrasSituacao = { situacao: "OBRIGATORIA", fotoProblema: "OBRIGATORIA" };

describe("a regra da empresa (Configuracao.app_situacao_equipamento)", () => {
  it("padrão de fábrica: situação obrigatória, foto do problema opcional (com o lembrete)", () => {
    expect(REGRAS_SITUACAO_PADRAO).toEqual({ situacao: "OBRIGATORIA", fotoProblema: "OPCIONAL" });
    expect(CONFIG_APP_PADRAO.situacaoEquipamento).toEqual(REGRAS_SITUACAO_PADRAO);
    expect(MODOS_SITUACAO).toEqual(["OBRIGATORIA", "OPCIONAL", "DESLIGADA"]);
    expect(MODOS_FOTO_PROBLEMA).toEqual(["OPCIONAL", "OBRIGATORIA"]);
    // retrato guardado antes desta versão: opcional (e nada conta, ver recalcular)
    expect(REGRAS_SITUACAO_RETRATO_ANTIGO).toEqual({ situacao: "OPCIONAL", fotoProblema: "OPCIONAL" });
  });

  it("leitura tolerante: vazio, parcial ou com valor estranho cai no padrão de fábrica campo a campo", () => {
    expect(lerRegrasSituacao(null)).toEqual(REGRAS_SITUACAO_PADRAO);
    expect(lerRegrasSituacao(undefined)).toEqual(REGRAS_SITUACAO_PADRAO);
    expect(lerRegrasSituacao("OBRIGATORIA")).toEqual(REGRAS_SITUACAO_PADRAO);
    expect(lerRegrasSituacao([])).toEqual(REGRAS_SITUACAO_PADRAO);
    expect(lerRegrasSituacao({ situacao: "DESLIGADA" })).toEqual({ situacao: "DESLIGADA", fotoProblema: "OPCIONAL" });
    expect(lerRegrasSituacao({ fotoProblema: "OBRIGATORIA" })).toEqual({ situacao: "OBRIGATORIA", fotoProblema: "OBRIGATORIA" });
    expect(lerRegrasSituacao({ situacao: "TALVEZ", fotoProblema: 1 })).toEqual(REGRAS_SITUACAO_PADRAO);
    expect(regrasSituacaoNoPadrao(REGRAS_SITUACAO_PADRAO)).toBe(true);
    expect(regrasSituacaoNoPadrao(OPCIONAL)).toBe(false);
    expect(regrasSituacaoNoPadrao(FOTO_OBRIGATORIA)).toBe(false);
  });

  it("o schema da API (PUT /api/configuracoes): só os modos conhecidos, sem chave a mais", () => {
    expect(regrasSituacaoSchema.safeParse({ situacao: "OPCIONAL", fotoProblema: "OBRIGATORIA" }).success).toBe(true);
    expect(regrasSituacaoSchema.safeParse({}).success).toBe(true);
    expect(regrasSituacaoSchema.safeParse({ situacao: "TALVEZ" }).success).toBe(false);
    expect(regrasSituacaoSchema.safeParse({ fotoProblema: "SEMPRE" }).success).toBe(false);
    expect(regrasSituacaoSchema.safeParse({ situacao: "OPCIONAL", outra: 1 }).success).toBe(false);
  });

  it("ConfigApp: a linha da empresa vira a regra; igual à de fábrica volta vazia no payload (segue o padrão)", () => {
    expect(normalizarConfigApp(null).situacaoEquipamento).toEqual(REGRAS_SITUACAO_PADRAO);
    expect(normalizarConfigApp({ appSituacaoEquipamento: null }).situacaoEquipamento).toEqual(REGRAS_SITUACAO_PADRAO);
    expect(normalizarConfigApp({ appSituacaoEquipamento: { situacao: "DESLIGADA" } }).situacaoEquipamento).toEqual(DESLIGADA);
    expect(normalizarConfigApp({ appSituacaoEquipamento: { situacao: "LIXO" } }).situacaoEquipamento).toEqual(REGRAS_SITUACAO_PADRAO);
    expect(configAppParaPayload(CONFIG_APP_PADRAO).appSituacaoEquipamento).toBeNull();
    expect(configAppParaPayload({ ...CONFIG_APP_PADRAO, situacaoEquipamento: OPCIONAL }).appSituacaoEquipamento).toEqual(OPCIONAL);
  });
});

describe("o que falta na situação (só no app)", () => {
  it("obrigatória: sem escolha falta a situação; Normal está pronta; Atenção/Parado pedem o que está acontecendo", () => {
    expect(faltasDaSituacao(equip("q", TUDO_OK), OBRIGATORIA, false)).toEqual(["situacao"]);
    expect(faltasDaSituacao(equip("q", TUDO_OK, { situacao: "FUNCIONANDO" }), OBRIGATORIA, false)).toEqual([]);
    expect(faltasDaSituacao(equip("q", TUDO_OK, { situacao: "COM_RESTRICAO" }), OBRIGATORIA, false)).toEqual(["descricao"]);
    expect(faltasDaSituacao(equip("q", TUDO_OK, { situacao: "PARADO", necessidade: "   " }), OBRIGATORIA, false)).toEqual(["descricao"]);
    expect(faltasDaSituacao(equip("q", TUDO_OK, { situacao: "PARADO", necessidade: "compressor não parte" }), OBRIGATORIA, false)).toEqual([]);
  });

  it("a descrição vale em texto OU em áudio (o do servidor ou o gravado agora; tirar o áudio volta a pedir)", () => {
    const parado = (extra: Partial<EquipamentoTela>) => equip("q", TUDO_OK, { situacao: "PARADO", ...extra });
    expect(faltasDaSituacao(parado({ situacaoAudio: true }), OBRIGATORIA, false)).toEqual([]);
    expect(faltasDaSituacao(parado({ situacaoAudioLocal: "data:audio/webm;base64,AAAA" }), OBRIGATORIA, false)).toEqual([]);
    expect(faltasDaSituacao(parado({ situacaoAudio: true, situacaoAudioLocal: null }), OBRIGATORIA, false)).toEqual(["descricao"]);
    expect(temAudioSituacao({ situacaoAudio: true })).toBe(true);
    expect(temAudioSituacao({ situacaoAudio: true, situacaoAudioLocal: null })).toBe(false);
    expect(temAudioSituacao({})).toBe(false);
  });

  it("a foto do problema: opcional não falta; a empresa que obriga, falta até tirar (as outras fotos não contam)", () => {
    const atencao = (fotos: FotoTela[]) => equip("q", TUDO_OK, { situacao: "COM_RESTRICAO", necessidade: "vazamento", fotos });
    expect(faltasDaSituacao(atencao([]), OBRIGATORIA, false)).toEqual([]);
    expect(faltasDaSituacao(atencao([]), FOTO_OBRIGATORIA, false)).toEqual(["foto"]);
    expect(faltasDaSituacao(atencao([fotoAntes]), FOTO_OBRIGATORIA, false)).toEqual(["foto"]);
    expect(faltasDaSituacao(atencao([fotoProblema]), FOTO_OBRIGATORIA, false)).toEqual([]);
    expect(faltasDaSituacao(equip("q", TUDO_OK, { situacao: "PARADO" }), FOTO_OBRIGATORIA, false)).toEqual(["descricao", "foto"]);
    // em Normal a foto do problema não é pedida
    expect(faltasDaSituacao(equip("q", TUDO_OK, { situacao: "FUNCIONANDO" }), FOTO_OBRIGATORIA, false)).toEqual([]);
    expect(ehFotoProblema(fotoProblema)).toBe(true);
    expect(ehFotoProblema(fotoAntes)).toBe(false);
  });

  it("opcional: sem escolha ou Normal não conta; Atenção/Parado ainda pedem a descrição", () => {
    expect(faltasDaSituacao(equip("q", TUDO_OK), OPCIONAL, false)).toBeUndefined();
    expect(faltasDaSituacao(equip("q", TUDO_OK, { situacao: "FUNCIONANDO" }), OPCIONAL, false)).toBeUndefined();
    expect(faltasDaSituacao(equip("q", TUDO_OK, { situacao: "PARADO" }), OPCIONAL, false)).toEqual(["descricao"]);
  });

  it("não conta: seção desligada, atividade encerrada (só leitura) e equipamento não atendido (o motivo diz tudo)", () => {
    expect(faltasDaSituacao(equip("q", TUDO_OK, { situacao: "PARADO" }), DESLIGADA, false)).toBeUndefined();
    expect(faltasDaSituacao(equip("q", TUDO_OK, { situacao: "PARADO" }), OBRIGATORIA, true)).toBeUndefined();
    expect(faltasDaSituacao(equip("q", {}, { feito: false, observacao: "sala trancada" }), OBRIGATORIA, false)).toBeUndefined();
  });

  it("pedeDescricao: só Atenção e Parado", () => {
    expect([pedeDescricao("FUNCIONANDO"), pedeDescricao("COM_RESTRICAO"), pedeDescricao("PARADO"), pedeDescricao(null)]).toEqual([false, true, true, false]);
  });

  it("o rótulo da pendência no 'ver o que falta'", () => {
    expect(rotuloFaltaSituacao(["situacao"])).toBe("Situação");
    expect(rotuloFaltaSituacao(["descricao"])).toBe("O que está acontecendo");
    expect(rotuloFaltaSituacao(["descricao", "foto"])).toBe("O que está acontecendo e foto do problema");
    expect(rotuloFaltaSituacao([])).toBe("");
  });
});

describe("as faltas na conta do equipamento (pendencias e contagem)", () => {
  const base = (extra: Partial<EquipamentoParaPendencia> = {}): EquipamentoParaPendencia => ({
    equipamentoId: "q", titulo: "Split q", feito: true, itens: [item("iFiltro", "Limpeza dos filtros")] as never,
    respostas: { iFiltro: resp("OK") } as never, fotosPorItem: {}, observacao: null, ...extra,
  } as EquipamentoParaPendencia);

  it("o servidor (sem `situacao`) continua como antes; o app soma a situação ao 'completo' e ao texto", () => {
    const servidor = faltasEquipamento(base());
    expect(servidor.situacao).toBeUndefined();
    expect(completo(servidor)).toBe(true);
    const pronta = faltasEquipamento(base({ situacao: [] }));
    expect(completo(pronta)).toBe(true);
    const falta = faltasEquipamento(base({ situacao: ["descricao", "foto"] }));
    expect(completo(falta)).toBe(false);
    expect(textoFaltas(falta)).toContain("o que está acontecendo, a foto do problema");
    expect(textoFaltas(faltasEquipamento(base({ situacao: ["situacao"] })))).toContain("a situação");
    // a conclusão da atividade no app também espera
    expect(verificarConclusao([base({ situacao: ["situacao"] })]).ok).toBe(false);
    expect(verificarConclusao([base({ situacao: [] })]).ok).toBe(true);
  });

  it("contagem: a situação vale como um item a mais (Faltam N) e a pendência pula até a seção", () => {
    const itens = [item("iFiltro", "Limpeza dos filtros")] as never;
    const sem = contagemDoEquipamento({ itens, faltas: { ...vazio } });
    expect([sem.total, sem.faltam]).toEqual([1, 0]);
    const pronta = contagemDoEquipamento({ itens, faltas: { ...vazio, situacao: [] } });
    expect([pronta.total, pronta.faltam, pronta.prontos]).toEqual([2, 0, 2]);
    const falta = contagemDoEquipamento({ itens, faltas: { ...vazio, situacao: ["situacao"] } });
    expect([falta.total, falta.faltam]).toEqual([2, 1]);
    expect(falta.pendencias).toEqual([{ chave: "situacao", item: null, alvo: "situacao", rotulo: "Situação" }]);
  });
});

describe("Tudo normal, o aviso discreto e o lembrete único", () => {
  it("Tudo normal marca OK só os de OK/Atenção/N.A. sem resposta (a medição fica) e devolve quais (para o Desfazer)", () => {
    const e = equip("q", { iDreno: resp("ATENCAO", { observacao: "lodo" }) }, { feito: false });
    const { e: depois, marcados } = tudoNormalNoEquipamento(e);
    expect(marcados).toEqual(["iFiltro"]);
    expect(depois.respostas.iFiltro.status).toBe("OK");
    expect(depois.respostas.iDreno.status).toBe("ATENCAO");
    expect(depois.respostas.iTemp).toBeUndefined();
    expect(depois.feito).toBe(true);
    const nada = tudoNormalNoEquipamento(equip("q", TUDO_OK, { feito: false }));
    expect([nada.marcados, nada.e.feito]).toEqual([[], false]);
  });

  it("com o checklist OK depois de marcar, já vai Normal — só quando a situação é obrigatória e ainda não escolhida", () => {
    const depois = tudoNormalNoEquipamento(equip("q", {})).e;
    expect(situacaoDoTudoNormal(depois, OBRIGATORIA)).toBe("FUNCIONANDO");
    expect(situacaoDoTudoNormal(depois, OPCIONAL)).toBeNull(); // opcional: como antes, só a sugestão
    expect(situacaoDoTudoNormal(depois, DESLIGADA)).toBeNull();
    expect(situacaoDoTudoNormal({ ...depois, situacao: "PARADO" }, OBRIGATORIA)).toBeNull(); // o técnico já escolheu
    const comAtencao = tudoNormalNoEquipamento(equip("q", { iDreno: resp("ATENCAO") })).e;
    expect(situacaoDoTudoNormal(comAtencao, OBRIGATORIA)).toBeNull();
    const medicaoFora = tudoNormalNoEquipamento(equip("q", { iTemp: resp(null, { valor: 30, unidade: "°C" }) })).e;
    expect(situacaoDoTudoNormal(medicaoFora, OBRIGATORIA)).toBeNull();
  });

  it("o aviso: Normal escolhido com Atenção (ou medição fora) no checklist; uma linha curta", () => {
    expect(MSG_NORMAL_COM_ATENCAO).toBe("Checklist com Atenção");
    expect(avisoNormalComAtencao(equip("q", { iDreno: resp("ATENCAO") }, { situacao: "FUNCIONANDO" }))).toBe(true);
    expect(avisoNormalComAtencao(equip("q", { iTemp: resp(null, { valor: 30, unidade: "°C" }) }, { situacao: "FUNCIONANDO" }))).toBe(true);
    expect(avisoNormalComAtencao(equip("q", TUDO_OK, { situacao: "FUNCIONANDO" }))).toBe(false);
    expect(avisoNormalComAtencao(equip("q", { iDreno: resp("ATENCAO") }))).toBe(false); // sem escolha: a sugestão já diz
    expect(avisoNormalComAtencao(equip("q", { iDreno: resp("ATENCAO") }, { situacao: "PARADO" }))).toBe(false);
  });

  it("o lembrete da foto do problema: uma vez, em Atenção/Parado sem a foto, quando ela é opcional", () => {
    expect(MSG_LEMBRETE_FOTO_PROBLEMA).toBe("Sem foto do problema. Tirar agora?");
    const parado = equip("q", TUDO_OK, { situacao: "PARADO", necessidade: "não liga" });
    expect(lembrarFotoProblema(parado, OBRIGATORIA, false)).toBe(true);
    expect(lembrarFotoProblema(parado, OPCIONAL, false)).toBe(true);
    expect(lembrarFotoProblema(parado, OBRIGATORIA, true)).toBe(false); // já lembrou
    expect(lembrarFotoProblema(parado, FOTO_OBRIGATORIA, false)).toBe(false); // obrigatória: está no "Faltam", não lembra
    expect(lembrarFotoProblema(parado, DESLIGADA, false)).toBe(false);
    expect(lembrarFotoProblema({ ...parado, fotos: [fotoProblema] }, OBRIGATORIA, false)).toBe(false);
    expect(lembrarFotoProblema({ ...parado, fotos: [fotoAntes] }, OBRIGATORIA, false)).toBe(true);
    expect(lembrarFotoProblema(equip("q", TUDO_OK, { situacao: "FUNCIONANDO" }), OBRIGATORIA, false)).toBe(false);
  });
});

describe("na fila do aparelho (sem sinal)", () => {
  const retrato = (equipamentos: EquipamentoTela[], regrasSituacao?: RegrasSituacao, bloqueada = false): RetratoAtividade => ({
    cartao: {} as never, equipamentosUnidade: [], checklistsPorTipo: {}, geradoEm: "2026-12-06T12:00:00.000Z",
    execucao: {
      atividade: { id: "a1", titulo: "Preventiva", status: "EM_ANDAMENTO", tipoOs: null }, os: { id: "o1", numero: "OS-1", status: "ABERTA", clienteId: "c1", unidadeId: null },
      bloqueada, adicionais: [], conclusao: { ok: true, semEquipamento: false, pendencias: [], atendidos: 1, naoAtendidos: 0, mensagem: null, dispensa: null } as never,
      equipamentos, ...(regrasSituacao && { regrasSituacao }),
    },
  } as RetratoAtividade);
  let seq = 0;
  const opFila = (tipo: string, extra: Record<string, unknown>, estado: OperacaoFila["estado"] = "pendente"): OperacaoFila =>
    ({ id: `op${++seq}`, seq, tipo, atividadeId: "a1", equipamentoId: "q1", criadoEm: "2026-12-06T12:01:00.000Z", estado, tentativas: 0, ...extra }) as never;

  it("obrigatória: o equipamento com o checklist pronto ainda falta a situação; Parado pede a descrição; o áudio resolve", () => {
    const r = retrato([equip("q1", TUDO_OK)], OBRIGATORIA);
    let e = estadoDaAtividade(r, []).equipamentos[0];
    expect([e.completo, e.faltas.situacao]).toEqual([false, ["situacao"]]);
    const parado = opFila("situacaoEquipamento", { dados: { situacao: "PARADO", antes: { situacao: null, necessidade: null } } });
    e = estadoDaAtividade(r, [parado]).equipamentos[0];
    expect([e.completo, e.faltas.situacao]).toEqual([false, ["descricao"]]);
    const audio = opFila("audioSituacao", { dataUrl: "data:audio/webm;base64,GkXfo0AgQoaBAUL3gQFC8oEEQvOBCEKCQAR3ZWJt" });
    e = estadoDaAtividade(r, [parado, audio]).equipamentos[0];
    expect([e.completo, e.faltas.situacao, e.feito]).toEqual([true, [], true]);
    // tirar o áudio volta a pedir
    e = estadoDaAtividade(r, [parado, audio, opFila("audioSituacao", { dataUrl: null })]).equipamentos[0];
    expect(e.faltas.situacao).toEqual(["descricao"]);
  });

  it("retrato antigo (sem as regras) e atividade encerrada: a situação não conta, como antes", () => {
    const antigo = estadoDaAtividade(retrato([equip("q1", TUDO_OK)]), []).equipamentos[0];
    expect([antigo.completo, antigo.faltas.situacao]).toEqual([true, undefined]);
    const encerrada = estadoDaAtividade(retrato([equip("q1", TUDO_OK)], OBRIGATORIA, true), []).equipamentos[0];
    expect(encerrada.faltas.situacao).toBeUndefined();
    const desligada = estadoDaAtividade(retrato([equip("q1", TUDO_OK)], DESLIGADA), []).equipamentos[0];
    expect([desligada.completo, desligada.faltas.situacao]).toEqual([true, undefined]);
  });

  it("recalcular leva a situação também ao Concluir da atividade", () => {
    const x = retrato([equip("q1", TUDO_OK)], OBRIGATORIA).execucao as ExecucaoTela;
    expect(recalcular(x).conclusao.ok).toBe(false);
    expect(recalcular({ ...x, equipamentos: [equip("q1", TUDO_OK, { situacao: "FUNCIONANDO" })] }).conclusao.ok).toBe(true);
  });

  it("a foto do problema entra na tela sem marcar o atendido; a foto comum continua marcando", () => {
    const r = retrato([equip("q1", {}, { feito: false, completo: false })], OBRIGATORIA);
    const fp = opFila("foto", { dados: { dataUrl: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAE", problema: true, clientId: "foto-problema-0001" } });
    const e = estadoDaAtividade(r, [fp]).equipamentos[0];
    expect(e.feito).toBe(false);
    expect(e.fotos).toHaveLength(1);
    expect(e.fotos[0]).toMatchObject({ problema: true, itemId: null, momento: null, pendente: true });
    const comum = opFila("foto", { dados: { dataUrl: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAE", momento: "ANTES", clientId: "foto-antes-0001" } });
    const e2 = estadoDaAtividade(r, [comum]).equipamentos[0];
    expect([e2.feito, e2.fotos[0].problema]).toEqual([true, undefined]);
  });

  it("o áudio da situação: operação da fila do equipamento; recusada não trava a atividade nem vale na tela", () => {
    const base = { id: "11111111-1111-4111-8111-111111111111", atividadeId: "a1", em: "2026-12-06T12:00:00.000Z", tipo: "audioSituacao", equipamentoId: "q1" };
    expect(operacaoSchema.safeParse({ ...base, dataUrl: "data:audio/webm;base64,GkXfo0AgQoaBAUL3gQFC8oEEQvOBCEKCQAR3ZWJt" }).success).toBe(true);
    expect(operacaoSchema.safeParse({ ...base, dataUrl: null }).success).toBe(true);
    expect(operacaoSchema.safeParse({ ...base, dataUrl: "curto" }).success).toBe(false);
    expect(operacaoSchema.safeParse({ ...base, dataUrl: null, extra: 1 }).success).toBe(false);
    expect(NAO_TRAVAM.has("audioSituacao")).toBe(true);
    expect(NAO_VALEM_RECUSADAS.has("audioSituacao")).toBe(true);
    expect(travaAtividade({ estado: "erro", tipo: "audioSituacao" })).toBe(false);
    expect(esperaRecusada("audioSituacao")).toBe(true);
    const r = retrato([equip("q1", TUDO_OK, { situacao: "PARADO" })], OBRIGATORIA);
    const recusada = opFila("audioSituacao", { dataUrl: "data:audio/webm;base64,GkXfo0AgQoaBAUL3gQFC8oEEQvOBCEKCQAR3ZWJt" }, "erro");
    expect(estadoDaAtividade(r, [recusada]).equipamentos[0].faltas.situacao).toEqual(["descricao"]);
  });

  it("a foto do problema no schema: sem item e sem antes/depois", () => {
    const d = { dataUrl: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAE" };
    expect(fotoSchema.safeParse({ ...d, problema: true }).success).toBe(true);
    expect(fotoSchema.safeParse({ ...d, problema: true, itemId: "i1" }).success).toBe(false);
    expect(fotoSchema.safeParse({ ...d, problema: true, momento: "DEPOIS" }).success).toBe(false);
    expect(fotoSchema.safeParse({ ...d, problema: false, momento: "DEPOIS" }).success).toBe(true);
  });
});
