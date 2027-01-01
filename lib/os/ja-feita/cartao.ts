/**
 * OS DO QUE JÁ FOI FEITO: o cartão que a pessoa confere, e o que ele vira ao confirmar. Puro.
 *
 * A OS nasce pela rota da tela Nova OS (POST /api/ordens) e a execução sobe pelo envio de sempre (POST /api/tecnico/sync):
 * nenhuma gravação é própria daqui. O id de cada gravação nasce na confirmação e não muda: reenviar não repete.
 */
import { clienteDaEscolha } from "@/lib/clientes/escolha";
import { instanteBR } from "@/lib/fuso";
import { LEGENDA_MIN, limparLegenda } from "@/lib/os/galeria";
import { MSG_SEM_TIPO_OS } from "@/lib/os/nova-os";
import { MSG_QUANDO_FUTURO, erroDoQuando } from "@/lib/os/ja-feita/registro";
import type { CampoLido, LeituraFala } from "@/lib/os/ja-feita/leitura";
import type { NovaOperacao } from "@/lib/tecnico/offline/tipos";

export interface EquipamentoDoCartao { id: string; nome: string; detalhe: string }
/** `trecho`: veio da fala (ausente = digitado) */
export interface MaterialDoCartao { descricao: string; quantidade: number; unidade: string; trecho?: string }
export interface CartaoJaFeita {
  clienteId: string; unidadeId: string; contratoId: string; tipoOsId: string; descricao: string;
  equipamentos: EquipamentoDoCartao[];
  tecnicos: { id: string; nome: string }[]; responsavelId: string | null; equipeId: string | null; equipeIds?: string[]; veiculoId: string | null;
  /** Início e conclusão: AAAA-MM-DD e HH:MM, em Brasília ("" = não informado) */
  dia: string; inicio: string; diaFim: string; fim: string;
  /** O que foi usado e não é de um equipamento conferido */
  materiais: MaterialDoCartao[];
  /** Os nomes do que já foi achado, por id: o cartão mostra enquanto as listas não chegam (ou sem internet) */
  nomes: Record<string, string>;
}
export const CARTAO_VAZIO: CartaoJaFeita = {
  clienteId: "", unidadeId: "", contratoId: "", tipoOsId: "", descricao: "", equipamentos: [], tecnicos: [], responsavelId: null, equipeId: null, veiculoId: null,
  dia: "", inicio: "", diaFim: "", fim: "", materiais: [], nomes: {},
};

/** O que a leitura achou de cada campo: o trecho da fala, as opções (dois parecidos) ou por que ficou em branco */
export interface Lido { cartao: CartaoJaFeita; trechos: Partial<Record<CampoLido, string>>; opcoes: Partial<Record<CampoLido, string[]>>; avisos: Partial<Record<CampoLido, string>>; eu: { id: string; nome: string } | null;
  /** O que a fala disse, já lido: a escolha de uma opção não lê de novo */
  leitura?: LeituraFala }

/**
 * O dia da conclusão acompanha o do início enquanto ninguém escolhe outro. Fim de madrugada só é do dia seguinte quando o
 * início é da noite ("das 22h à 1h"). Sem o dia do início ou sem a hora da conclusão, fica em branco.
 */
export function comDiaDaConclusao(c: CartaoJaFeita, editados: readonly CampoLido[] = []): CartaoJaFeita {
  if (editados.includes("diaFim")) return c;
  const vira = !!c.inicio && c.fim < c.inicio && c.inicio >= "18:00" && c.fim <= "08:00";
  return { ...c, diaFim: !c.dia || !c.fim ? "" : vira ? new Date(Date.parse(`${c.dia}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10) : c.dia };
}

/** Leu de novo: o que a pessoa já tinha escolhido ou digitado fica */
export function manterEditados(novo: CartaoJaFeita, antes: CartaoJaFeita, editados: readonly CampoLido[]): CartaoJaFeita {
  const tem = (k: CampoLido) => editados.includes(k), c = { ...novo, nomes: { ...antes.nomes, ...novo.nomes } };
  if (tem("cliente")) Object.assign(c, { clienteId: antes.clienteId, unidadeId: antes.unidadeId, contratoId: antes.contratoId, equipamentos: antes.equipamentos });
  if (tem("local")) Object.assign(c, { unidadeId: antes.unidadeId, contratoId: antes.contratoId });
  if (tem("equipamentos")) c.equipamentos = antes.equipamentos;
  if (tem("tipo")) c.tipoOsId = antes.tipoOsId;
  if (tem("servico")) c.descricao = antes.descricao;
  if (tem("executor")) Object.assign(c, { tecnicos: antes.tecnicos, responsavelId: antes.responsavelId, equipeId: antes.equipeId, equipeIds: antes.equipeIds, veiculoId: antes.veiculoId });
  for (const k of ["dia", "inicio", "diaFim", "fim"] as const) if (tem(k)) c[k] = antes[k];
  c.materiais = [...c.materiais, ...antes.materiais.filter((m) => !m.trecho)];
  return comDiaDaConclusao(c, editados);
}

/** As fotos dizem o dia e a hora? Só quando todas são do mesmo dia */
export function horaDasFotos(fotos: readonly Pick<FotoDoCartao, "tiradaEm">[], chaves: { dia: (d: string) => string; hora: (d: string) => string }): Pick<CartaoJaFeita, "dia" | "inicio" | "fim"> | null {
  const quando = fotos.flatMap((f) => (f.tiradaEm ? [f.tiradaEm] : [])).sort();
  if (!quando.length || quando.length < fotos.length || new Set(quando.map(chaves.dia)).size > 1) return null;
  return { dia: chaves.dia(quando[0]), inicio: chaves.hora(quando[0]), fim: chaves.hora(quando[quando.length - 1]) };
}

export const emBranco = (c: CartaoJaFeita): CampoLido[] => ([
  ["cliente", c.clienteId], ["local", c.unidadeId], ["equipamentos", c.equipamentos.length], ["tipo", c.tipoOsId], ["servico", c.descricao.trim()],
  ["executor", c.tecnicos.length], ["dia", c.dia], ["inicio", c.inicio], ["diaFim", c.diaFim], ["fim", c.fim],
] as const).filter(([, v]) => !v).map(([k]) => k);

/** Dia e hora em Brasília → o instante ("" = falta algum dos dois) */
export function instanteDe(dia: string, hora: string): string {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dia), h = /^(\d{2}):(\d{2})$/.exec(hora);
  return d && h ? instanteBR(+d[1], +d[2] - 1, +d[3], +h[1], +h[2]).toISOString() : "";
}
export function momentos(c: Pick<CartaoJaFeita, "dia" | "inicio" | "diaFim" | "fim">): { inicio: string; fim: string } {
  return { inicio: instanteDe(c.dia, c.inicio), fim: instanteDe(c.diaFim, c.fim) };
}

export type ErrosDoCartao = Partial<Record<CampoLido, string>>;
/** O que falta para confirmar: o que a tela Nova OS exige, mais o dia e as horas reais. No app, o tipo é opcional */
export function errosDoCartao(c: CartaoJaFeita, agora = new Date(), app = false): ErrosDoCartao {
  const { inicio, fim } = momentos(c), erroInicio = inicio && erroDoQuando(inicio, agora);
  return {
    ...(!c.clienteId && { cliente: "Selecione o cliente." }),
    ...(!c.tipoOsId && !app && { tipo: MSG_SEM_TIPO_OS }),
    ...(c.descricao.trim().length < 5 && { servico: "Escreva a descrição da conclusão." }),
    ...(!c.tecnicos.length && { executor: "Informe quem fez o serviço." }),
    ...(!c.dia && { dia: "Informe a data de início." }),
    ...(!c.inicio ? { inicio: "Informe a hora de início." } : erroInicio && { inicio: MSG_QUANDO_FUTURO }),
    ...(!c.diaFim && { diaFim: "Informe a data de conclusão." }),
    ...(!c.fim ? { fim: "Informe a hora de conclusão." } : fim && inicio && fim < inicio ? { fim: "A conclusão não pode ser antes do início." } : fim && erroDoQuando(fim, agora) && { fim: MSG_QUANDO_FUTURO }),
  };
}

/** A legenda é opcional; escrita, segue o tamanho das outras fotos da OS */
export const legendaCurta = (f: Pick<FotoDoCartao, "legenda">) => !!f.legenda?.trim() && !limparLegenda(f.legenda);
export const MSG_LEGENDA_CURTA = `Escreva a legenda com pelo menos ${LEGENDA_MIN} caracteres.`;

/** `de`: a pessoa marcou de qual equipamento e se é de antes ou de depois; sem marcar, a foto é geral */
export interface FotoDoCartao { clientId: string; dataUrl: string; tiradaEm: string | null; legenda?: string; de?: { equipamentoId: string; momento: "ANTES" | "DEPOIS" } }
/**
 * Com um equipamento só e duas fotos ou mais, a primeira é sugerida como Antes e a última como Depois (pela hora em que
 * foram tiradas; sem a hora de todas, pela ordem em que entraram). É só sugestão: nada muda sem a confirmação, e some
 * quando alguma foto já foi marcada. Com uma foto, fica Foto geral.
 */
export function sugestaoAntesDepois(fotos: readonly Pick<FotoDoCartao, "clientId" | "tiradaEm" | "de">[], equipamentos: readonly { id: string }[]): Record<string, NonNullable<FotoDoCartao["de"]>> | null {
  if (equipamentos.length !== 1 || fotos.length < 2) return null;
  const equipamentoId = equipamentos[0].id;
  if (fotos.some((f) => f.de?.equipamentoId === equipamentoId)) return null;
  const ordem = fotos.every((f) => f.tiradaEm) ? [...fotos].sort((a, b) => Date.parse(a.tiradaEm!) - Date.parse(b.tiradaEm!)) : fotos;
  return { [ordem[0].clientId]: { equipamentoId, momento: "ANTES" }, [ordem[ordem.length - 1].clientId]: { equipamentoId, momento: "DEPOIS" } };
}
/** Uma gravação pronta para subir (sem a atividade, que só existe depois da OS) */
export type OperacaoPronta = Record<string, unknown> & { id: string; tipo: string; em: string };

/** O corpo da Nova OS. Ninguém é avisado: o serviço já foi feito */
export function corpoDaOs(c: CartaoJaFeita, chave: string, confirmadoEm: string, agora = new Date()) {
  return {
    clienteId: c.clienteId, ...(c.unidadeId && { unidadeId: c.unidadeId }), ...(c.contratoId && { contratoId: c.contratoId }),
    descricao: c.descricao.trim(), equipamentoIds: c.equipamentos.map((e) => e.id),
    execucao: {
      tipoOsId: c.tipoOsId, tecnicoIds: c.tecnicos.map((t) => t.id), responsavelId: c.responsavelId, equipeId: c.equipeId, ...(c.equipeIds?.length && { equipeIds: c.equipeIds }),
      veiculoId: c.veiculoId, dataAgendada: momentos(c).inicio, avisarTecnicos: false,
    },
    registroDepois: { chave, terminoEm: momentos(c).fim, em: confirmadoEm, agora: agora.toISOString() },
  };
}

/** O corpo da Nova OS do app: a OS é de quem está no aparelho. O equipamento entra pelo envio, como na OS aberta lá */
export function corpoDaOsNoApp(c: CartaoJaFeita, chave: string, confirmadoEm: string, agora = new Date()) {
  return { clienteId: clienteDaEscolha(c.clienteId), unidadeId: c.unidadeId || null, tipoOsId: c.tipoOsId || null, descricao: c.descricao.trim(), feitoEm: momentos(c).inicio, registroDepois: { chave, terminoEm: momentos(c).fim, em: confirmadoEm, agora: agora.toISOString() } };
}

/** A execução, na ordem do app: iniciar, o que foi conferido em cada equipamento, materiais, fotos e concluir */
export function operacoesDoCartao(c: CartaoJaFeita, conferidas: Record<string, NovaOperacao[]>, fotos: FotoDoCartao[], novoId: () => string, confirmadoEm: string, app = false): OperacaoPronta[] {
  const { inicio, fim } = momentos(c);
  const op = (tipo: string, extra: Record<string, unknown> = {}, em = confirmadoEm): OperacaoPronta => ({ id: novoId(), tipo, em, ...extra });
  const umSo = c.equipamentos.length === 1 ? c.equipamentos[0].id : null;
  return [
    ...(app && c.equipamentos.length ? [op("vincular", { equipamentoIds: c.equipamentos.map((e) => e.id) })] : []),
    op("iniciar", {}, inicio),
    ...c.equipamentos.flatMap((e) => [
      op("equipamento", { equipamentoId: e.id, dados: { feito: true } }),
      ...(conferidas[e.id] ?? []).map((o) => { const { atividadeId: _a, tipo, ...resto } = o as unknown as Record<string, unknown> & { tipo: string }; return op(tipo, resto); }),
    ]),
    ...c.materiais.map((m) => op("material", { dados: { clientId: novoId(), produtoId: null, descricao: m.descricao, unidade: m.unidade, quantidade: m.quantidade, equipamentoId: umSo } })),
    // A foto do equipamento recebe a legenda numa gravação própria, como no app; a geral já sobe com ela
    ...fotos.flatMap((f) => {
      const legenda = limparLegenda(f.legenda);
      if (!f.de || !c.equipamentos.some((e) => e.id === f.de!.equipamentoId)) return [op("fotoOs", { dados: { dataUrl: f.dataUrl, equipamentoId: umSo, clientId: f.clientId, origem: "GALERIA", tiradaEm: f.tiradaEm, ...(legenda && { legenda }) } })];
      return [
        op("foto", { equipamentoId: f.de.equipamentoId, dados: { dataUrl: f.dataUrl, momento: f.de.momento, clientId: f.clientId } }),
        ...(legenda ? [op("fotoLegenda", { dados: { clientId: f.clientId, legenda } })] : []),
      ];
    }),
    op("concluir", { dados: { resumo: c.descricao.trim(), terminoEm: fim } }),
  ];
}
