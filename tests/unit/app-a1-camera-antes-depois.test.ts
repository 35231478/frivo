/**
 * A1 — CÂMERA GUIADA COM ANTES E DEPOIS AUTOMÁTICO: regras puras.
 *  - qual grupo recebe a próxima foto em cada situação (primeira passagem, depois de "Iniciar limpeza", de volta ao
 *    equipamento com fotos);
 *  - mover a foto de grupo (a operação `fotoMomento`), aplicada na tela na hora (sem sinal) e validada como no servidor;
 *  - o perfil do tipo de OS: o automático é o padrão de fábrica; "em abas" e vistoria continuam como antes;
 *  - recusadas, a mudança de grupo e o "Iniciar limpeza" não travam a atividade nem valem na tela.
 */
import { describe, expect, it } from "vitest";
import {
  MSG_SO_QUEM_TIROU_MOVE, ROTULO_INICIAR_LIMPEZA, contarAoAbrir, fotoMomentoSchema, fotosDoGrupo, momentoDaCamera, mostrarIniciarLimpeza, operacaoMoverFoto,
  rotuloIniciarPasso, rotuloMover, rotuloPassoIniciado,
} from "@/lib/tecnico/camera-antes-depois";
import {
  ETAPAS_ANTES_DEPOIS_AUTO, ETAPAS_EQUIPAMENTO, ETAPAS_VISTORIA, etapaInicial, etapasDoTipo, etapasFeitas,
} from "@/lib/tecnico/etapas-equipamento";
import {
  ETAPAS_TIPO_OS, PERFIL_PADRAO, ROTULO_ETAPAS, antesDepoisAutomatico, etapasTipoOsSchema, itensDoPerfil, perfilDoTipoOs, sugestaoPorNome, temAntesDepois,
} from "@/lib/os/perfil-tipo-os";
import { avisoFotosAntesDepois } from "@/lib/tecnico/fotos-os";
import { operacaoSchema } from "@/lib/tecnico/sync";
import { ENTRAM_DEPOIS_DE_CONCLUIDA, NAO_TRAVAM, STATUS_JA_CONCLUIDA, esperaRecusada } from "@/lib/tecnico/offline/trava";
import { travaAtividade } from "@/lib/tecnico/offline/motor";
import { NAO_VALEM_RECUSADAS, estadoDaAtividade } from "@/lib/tecnico/offline/estado";
import { grupoNoPonto } from "@/components/tecnico/fotos-antes-depois";
import type { EquipamentoTela, FotoTela, OperacaoFila, RetratoAtividade } from "@/lib/tecnico/offline/tipos";

const foto = (extra: Partial<FotoTela>): FotoTela => ({ id: null, clientId: null, itemId: null, momento: null, ...extra });
const NADA = { antes: 0, depois: 0 };

describe("qual grupo recebe a foto da câmera do equipamento", () => {
  it("primeira passagem (nada de foto ao abrir, sem 'Iniciar limpeza'): ANTES — também na segunda sequência da mesma visita", () => {
    expect(momentoDaCamera({ limpezaIniciada: false, aoAbrir: NADA })).toBe("ANTES");
    // o que conta é o que havia AO ABRIR: as fotos de antes tiradas agora não mudam o grupo
    expect(momentoDaCamera({ limpezaIniciada: false, aoAbrir: contarAoAbrir([]) })).toBe("ANTES");
    expect(mostrarIniciarLimpeza({ limpezaIniciada: false, aoAbrir: NADA })).toBe(true);
  });
  it("depois de 'Iniciar limpeza' (neste aparelho ou em outro): DEPOIS, e o botão some", () => {
    expect(momentoDaCamera({ limpezaIniciada: true, aoAbrir: NADA })).toBe("DEPOIS");
    expect(mostrarIniciarLimpeza({ limpezaIniciada: true, aoAbrir: NADA })).toBe(false);
  });
  it("de volta ao equipamento que já tinha fotos de antes (ou de depois): DEPOIS, sem pedir 'Iniciar limpeza'", () => {
    expect(momentoDaCamera({ limpezaIniciada: false, aoAbrir: { antes: 2, depois: 0 } })).toBe("DEPOIS");
    expect(momentoDaCamera({ limpezaIniciada: false, aoAbrir: { antes: 0, depois: 1 } })).toBe("DEPOIS");
    expect(mostrarIniciarLimpeza({ limpezaIniciada: false, aoAbrir: { antes: 2, depois: 0 } })).toBe(false);
  });
  it("foto de antes feita e situação escolhida, sem o toque em 'Iniciar' (a câmera do celular não inicia sozinha): DEPOIS", () => {
    const feito = { limpezaIniciada: false, aoAbrir: NADA, antesAgora: 1, situacaoEscolhida: true };
    expect(momentoDaCamera(feito)).toBe("DEPOIS");
    expect(mostrarIniciarLimpeza(feito)).toBe(false);
    // sem foto de antes, ou sem o mínimo que o tipo de OS pede, a próxima ainda é de antes
    expect(momentoDaCamera({ ...feito, antesAgora: 0 })).toBe("ANTES");
    expect(momentoDaCamera({ ...feito, antesMinimo: 2 })).toBe("ANTES");
    expect(momentoDaCamera({ ...feito, situacaoEscolhida: false })).toBe("ANTES");
  });
  it("as fotos de ITEM do checklist e as gerais (sem antes/depois) não contam como 'já tinha fotos'", () => {
    const fotos = [foto({ id: "f1", itemId: "i1" }), foto({ id: "f2" }), foto({ id: "f3", momento: "ANTES" }), foto({ id: "f4", momento: "DEPOIS" }), foto({ id: "f5", momento: "DEPOIS" })];
    expect(contarAoAbrir(fotos)).toEqual({ antes: 1, depois: 2 });
    expect(contarAoAbrir([foto({ id: "f1", itemId: "i1" }), foto({ id: "f2" })])).toEqual(NADA);
    expect(fotosDoGrupo(fotos, "DEPOIS").map((f) => f.id)).toEqual(["f4", "f5"]);
  });
  it("os rótulos", () => {
    expect(ROTULO_INICIAR_LIMPEZA).toBe("Iniciar limpeza");
    expect(rotuloMover("DEPOIS")).toBe("Mover para Depois");
    expect(rotuloMover("ANTES")).toBe("Mover para Antes");
  });
  it("QA-60: a OS sem tipo não diz limpeza (Iniciar atendimento / Atendimento iniciado); com tipo, como antes", () => {
    expect(rotuloIniciarPasso(null)).toBe("Iniciar atendimento");
    expect(rotuloPassoIniciado(null)).toBe("Atendimento iniciado");
    expect(rotuloIniciarPasso(undefined)).toBe("Iniciar atendimento");
    expect(rotuloIniciarPasso({ id: "t1", nome: "Preventiva" })).toBe("Iniciar limpeza");
    expect(rotuloPassoIniciado({ id: "t1", nome: "Preventiva" })).toBe("Limpeza iniciada");
  });
});

describe("mover a foto de grupo: a operação fotoMomento", () => {
  it("pelo id do aparelho (ainda na fila) ou do servidor; para o mesmo grupo, ou foto de item, não há operação", () => {
    expect(operacaoMoverFoto("a1", foto({ clientId: "cli-1", momento: "ANTES" }), "DEPOIS"))
      .toEqual({ tipo: "fotoMomento", atividadeId: "a1", dados: { clientId: "cli-1", momento: "DEPOIS" } });
    expect(operacaoMoverFoto("a1", foto({ id: "f9", momento: "DEPOIS" }), "ANTES"))
      .toEqual({ tipo: "fotoMomento", atividadeId: "a1", dados: { id: "f9", momento: "ANTES" } });
    expect(operacaoMoverFoto("a1", foto({ id: "f9", momento: "DEPOIS" }), "DEPOIS")).toBeNull();
    expect(operacaoMoverFoto("a1", foto({ id: "f9", itemId: "i1" }), "DEPOIS")).toBeNull();
  });
  it("o schema da fila: uma foto (id OU clientId) e o grupo; nada a mais", () => {
    const base = { id: "11111111-1111-4111-8111-111111111111", atividadeId: "a1" };
    expect(operacaoSchema.safeParse({ ...base, tipo: "fotoMomento", dados: { clientId: "cli-1", momento: "DEPOIS" } }).success).toBe(true);
    expect(operacaoSchema.safeParse({ ...base, tipo: "fotoMomento", dados: { momento: "DEPOIS" } }).success).toBe(false);
    expect(operacaoSchema.safeParse({ ...base, tipo: "fotoMomento", dados: { id: "f1", clientId: "c", momento: "DEPOIS" } }).success).toBe(false);
    expect(operacaoSchema.safeParse({ ...base, tipo: "fotoMomento", dados: { id: "f1", momento: "GERAL" } }).success).toBe(false);
    expect(operacaoSchema.safeParse({ ...base, tipo: "fotoMomento", dados: { id: "f1", momento: "ANTES", legenda: "x" } }).success).toBe(false);
    expect(fotoMomentoSchema.parse({ id: "f1", momento: "ANTES" })).toEqual({ id: "f1", momento: "ANTES" });
  });
  it("'Iniciar limpeza' na fila: do equipamento, sem dados", () => {
    const base = { id: "11111111-1111-4111-8111-111111111111", atividadeId: "a1" };
    expect(operacaoSchema.safeParse({ ...base, tipo: "iniciarLimpeza", equipamentoId: "q1" }).success).toBe(true);
    expect(operacaoSchema.safeParse({ ...base, tipo: "iniciarLimpeza" }).success).toBe(false);
    expect(operacaoSchema.safeParse({ ...base, tipo: "iniciarLimpeza", equipamentoId: "q1", dados: {} }).success).toBe(false);
  });
  it("quem pode mover é quem pode excluir (a mensagem do N8)", () => {
    expect(MSG_SO_QUEM_TIROU_MOVE).toBe("Só quem tirou a foto pode mudar o grupo. Fale com o escritório.");
  });
});

describe("no aparelho: aplicadas na tela na hora (sem sinal)", () => {
  const vazio = { semResposta: [], semFoto: [], semObservacao: [], formulario: null };
  const equip = (id: string, fotos: FotoTela[], extra: Partial<EquipamentoTela> = {}): EquipamentoTela => ({
    vinculoId: `v-${id}`, feito: true, observacao: null,
    equipamento: { id, titulo: `Split ${id}`, descricao: "Split", fabricante: "Marca Demo", tag: null, numeroSerie: null, local: "Sala 1", unidade: "Matriz", ativo: true, tipo: { id: "te1", nome: "Split" } },
    itens: [], respostas: {}, fotos, formulario: null, faltas: vazio, completo: true, ...extra,
  });
  const retrato = (equipamentos: EquipamentoTela[]): RetratoAtividade => ({
    cartao: {} as never, equipamentosUnidade: [], checklistsPorTipo: {}, geradoEm: "2026-12-06T12:00:00.000Z",
    execucao: {
      atividade: { id: "a1", titulo: "Higienização", status: "EM_ANDAMENTO", tipoOs: null }, os: { id: "o1", numero: "OS-1", status: "ABERTA", clienteId: "c1", unidadeId: null },
      bloqueada: false, adicionais: [], conclusao: { ok: true, semEquipamento: false, pendencias: [], atendidos: 1, naoAtendidos: 0, mensagem: null, dispensa: null } as never,
      equipamentos,
    },
  });
  let seq = 0;
  const opFila = (o: Record<string, unknown>, estado: OperacaoFila["estado"] = "pendente"): OperacaoFila =>
    ({ id: `op${++seq}`, seq, atividadeId: "a1", em: "2026-12-06T13:05:00.000Z", criadoEm: "2026-12-06T13:05:00.000Z", estado, tentativas: 0, ...o }) as never;

  it("a foto que acabou de entrar na fila muda de grupo pelo id do aparelho; a do servidor, pelo id; a de item não", () => {
    const r = retrato([equip("q1", [foto({ id: "f1", momento: "ANTES" }), foto({ id: "fi", itemId: "i1" })])]);
    const fila = [
      opFila({ tipo: "foto", equipamentoId: "q1", dados: { dataUrl: "data:image/jpeg;base64,AAAA", clientId: "cli-1", momento: "ANTES" } }),
      opFila({ tipo: "fotoMomento", dados: { clientId: "cli-1", momento: "DEPOIS" } }),
      opFila({ tipo: "fotoMomento", dados: { id: "f1", momento: "DEPOIS" } }),
      opFila({ tipo: "fotoMomento", dados: { id: "fi", momento: "DEPOIS" } }),
    ];
    const fotos = estadoDaAtividade(r, fila).equipamentos[0].fotos;
    expect(fotos.map((f) => [f.id ?? f.clientId, f.momento])).toEqual([["f1", "DEPOIS"], ["fi", null], ["cli-1", "DEPOIS"]]);
    // e volta: o último toque vale
    const volta = estadoDaAtividade(r, [...fila, opFila({ tipo: "fotoMomento", dados: { id: "f1", momento: "ANTES" } })]).equipamentos[0].fotos;
    expect(volta.find((f) => f.id === "f1")!.momento).toBe("ANTES");
  });

  it("'Iniciar limpeza' vale já; o primeiro toque fica (repetir não muda; o do servidor prevalece)", () => {
    const fila = [opFila({ tipo: "iniciarLimpeza", equipamentoId: "q1" }), opFila({ tipo: "iniciarLimpeza", equipamentoId: "q1", em: "2026-12-06T14:00:00.000Z" })];
    expect(estadoDaAtividade(retrato([equip("q1", [])]), fila).equipamentos[0].limpezaIniciadaEm).toBe("2026-12-06T13:05:00.000Z");
    expect(estadoDaAtividade(retrato([equip("q1", [], { limpezaIniciadaEm: "2026-12-06T12:30:00.000Z" })]), fila).equipamentos[0].limpezaIniciadaEm).toBe("2026-12-06T12:30:00.000Z");
    // não marca o equipamento como atendido nem mexe em outro equipamento
    const x = estadoDaAtividade(retrato([equip("q1", [], { feito: false, completo: false }), equip("q2", [])]), fila);
    expect([x.equipamentos[0].feito, x.equipamentos[1].limpezaIniciadaEm]).toEqual([false, undefined]);
  });

  it("recusadas pelo servidor: não valem na tela e não travam a atividade; a mudança de grupo e o início entram depois de concluída, como a foto", () => {
    for (const t of ["fotoMomento", "iniciarLimpeza"]) {
      expect(NAO_VALEM_RECUSADAS.has(t)).toBe(true);
      expect(NAO_TRAVAM.has(t)).toBe(true);
      expect(travaAtividade({ estado: "erro", tipo: t as never })).toBe(false);
    }
    const r = retrato([equip("q1", [foto({ id: "f1", momento: "ANTES" })])]);
    const x = estadoDaAtividade(r, [opFila({ tipo: "fotoMomento", dados: { id: "f1", momento: "DEPOIS" } }, "erro"), opFila({ tipo: "iniciarLimpeza", equipamentoId: "q1" }, "erro")]);
    expect([x.equipamentos[0].fotos[0].momento, x.equipamentos[0].limpezaIniciadaEm]).toEqual(["ANTES", undefined]);
    expect(ENTRAM_DEPOIS_DE_CONCLUIDA.has("fotoMomento")).toBe(true);
    expect(ENTRAM_DEPOIS_DE_CONCLUIDA.has("iniciarLimpeza")).toBe(true);
    expect(esperaRecusada("fotoMomento", STATUS_JA_CONCLUIDA)).toBe(false);
    // a mudança de grupo espera a foto dela recusada (outra recusa qualquer da atividade)
    expect(esperaRecusada("fotoMomento")).toBe(true);
  });
});

describe("o perfil do tipo de OS: cada empresa escolhe por tipo; o automático é o padrão de fábrica", () => {
  it("três escolhas, com rótulo; o padrão (tipo sem escolha, OS sem tipo, valor desconhecido) é o automático", () => {
    expect([...ETAPAS_TIPO_OS]).toEqual(["ANTES_DEPOIS", "ANTES_DEPOIS_ABAS", "FOTOS"]);
    expect(ROTULO_ETAPAS).toEqual({
      ANTES_DEPOIS: "Antes e depois automático (uma câmera)", ANTES_DEPOIS_ABAS: "Antes, Checklist e Depois (em abas)", FOTOS: "Fotos e Checklist (vistoria)",
    });
    expect(PERFIL_PADRAO.etapasEquipamento).toBe("ANTES_DEPOIS");
    expect(antesDepoisAutomatico(perfilDoTipoOs(null))).toBe(true);
    expect(antesDepoisAutomatico(perfilDoTipoOs({ etapasEquipamento: "OUTRA" }))).toBe(true);
    expect(antesDepoisAutomatico(perfilDoTipoOs({ etapasEquipamento: "ANTES_DEPOIS_ABAS" }))).toBe(false);
    expect(antesDepoisAutomatico(perfilDoTipoOs({ etapasEquipamento: "FOTOS" }))).toBe(false);
    expect(etapasTipoOsSchema.parse("ANTES_DEPOIS_ABAS")).toBe("ANTES_DEPOIS_ABAS");
    expect(etapasTipoOsSchema.parse("")).toBe("ANTES_DEPOIS");
  });
  it("as abas: automático = Fotos › Checklist; em abas = Antes › Checklist › Depois; vistoria = Fotos › Checklist (sem antes e depois)", () => {
    expect(etapasDoTipo("ANTES_DEPOIS")).toBe(ETAPAS_ANTES_DEPOIS_AUTO);
    expect(etapasDoTipo(undefined)).toBe(ETAPAS_ANTES_DEPOIS_AUTO);
    expect(ETAPAS_ANTES_DEPOIS_AUTO.map((e) => [e.id, e.rotulo])).toEqual([["antesDepois", "Fotos"], ["checklist", "Checklist e medições"]]);
    expect(etapasDoTipo("ANTES_DEPOIS_ABAS")).toBe(ETAPAS_EQUIPAMENTO);
    expect(etapasDoTipo("FOTOS")).toBe(ETAPAS_VISTORIA);
  });
  it("antes e depois (automático ou em abas) tiram do checklist os itens de foto antes/depois e avisam sem foto; a vistoria não", () => {
    const itens = [{ texto: "Foto antes" }, { texto: "Dreno" }];
    for (const e of ["ANTES_DEPOIS", "ANTES_DEPOIS_ABAS"] as const) {
      const p = { ...PERFIL_PADRAO, etapasEquipamento: e };
      expect(temAntesDepois(p)).toBe(true);
      expect(itensDoPerfil(itens, p).map((i) => i.texto)).toEqual(["Dreno"]);
      expect(avisoFotosAntesDepois(p, [{ momento: "ANTES" }])).toBe("Sem foto de depois");
    }
    expect(temAntesDepois({ ...PERFIL_PADRAO, etapasEquipamento: "FOTOS" })).toBe(false);
    // a sugestão pelo nome (só no tipo novo) continua: vistoria sem antes/depois; o resto, o padrão (automático)
    expect(sugestaoPorNome("Vistoria").etapasEquipamento).toBe("FOTOS");
    expect(sugestaoPorNome("Higienização").etapasEquipamento).toBe("ANTES_DEPOIS");
  });
  it("onde o equipamento abre e o visto da aba Fotos (antes E depois)", () => {
    const q = { fotosAntes: 0, fotosDepois: 0, respondidos: 0, completo: false };
    expect(etapaInicial(q, ETAPAS_ANTES_DEPOIS_AUTO)).toBe("antesDepois");
    expect(etapaInicial({ ...q, fotosAntes: 2 }, ETAPAS_ANTES_DEPOIS_AUTO)).toBe("checklist");
    expect(etapaInicial({ ...q, completo: true }, ETAPAS_ANTES_DEPOIS_AUTO)).toBe("checklist");
    expect(etapasFeitas({ ...q, fotosAntes: 2 }).antesDepois).toBe(false);
    expect(etapasFeitas({ ...q, fotosAntes: 2, fotosDepois: 1 }).antesDepois).toBe(true);
  });
  it("o cadastro do tipo de OS (escritório) oferece as três escolhas, com o texto de ajuda", async () => {
    const { CADASTROS } = await import("@/lib/cadastros/registro");
    const d = CADASTROS["tipos-os"];
    const c = d.campos.find((x) => x.key === "etapasEquipamento");
    expect(c?.opcoes?.map((o) => o.value)).toEqual(["ANTES_DEPOIS", "ANTES_DEPOIS_ABAS", "FOTOS"]);
    expect(c?.ajuda).toMatch(/Iniciar limpeza/);
    // tipo novo sem escolha: o automático; "em abas" grava
    expect(d.schemaCriar.parse({ nome: "Instalação" })).toMatchObject({ etapasEquipamento: "ANTES_DEPOIS" });
    expect(d.schemaCriar.parse({ nome: "Corretiva", etapasEquipamento: "ANTES_DEPOIS_ABAS" })).toMatchObject({ etapasEquipamento: "ANTES_DEPOIS_ABAS" });
  });
});

describe("o arrasto: o grupo sob o dedo", () => {
  const zona = (left: number, top: number, w: number, h: number) => ({ getBoundingClientRect: () => ({ left, top, right: left + w, bottom: top + h, width: w, height: h }) }) as unknown as HTMLElement;
  it("acha o grupo pela caixa dele; fora dos dois, nenhum; grupo sem caixa (escondido) não conta", () => {
    const zonas = { ANTES: zona(0, 100, 390, 120), DEPOIS: zona(0, 240, 390, 120) };
    expect(grupoNoPonto(zonas, 50, 150)).toBe("ANTES");
    expect(grupoNoPonto(zonas, 50, 300)).toBe("DEPOIS");
    expect(grupoNoPonto(zonas, 50, 230)).toBeNull();
    expect(grupoNoPonto({ ANTES: zona(0, 0, 0, 0), DEPOIS: null }, 0, 0)).toBeNull();
  });
});
