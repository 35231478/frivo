/**
 * NOVA TELA INICIAL do app do técnico (Meu dia, direção A escolhida pelo Edione, 20/12): o técnico abre e sabe na hora
 * o que fazer agora. As contas puras da tela (components/tecnico/inicio-dia):
 *  - o CARTÃO DE DESTAQUE é a OS de hoje em andamento; sem nenhuma, a próxima do dia (a primeira por fazer);
 *  - PARADO: as OS de hoje pausadas e as de dias anteriores, com o motivo e desde quando (sem "Atrasada" em vermelho);
 *  - DEPOIS: as outras OS de hoje ainda por fazer; ENCERRADAS: as concluídas e canceladas, no fim.
 * A OS de hoje vem sempre antes das paradas.
 */
import { horaBR, partesBR } from "@/lib/fuso";

/** Como cada OS entra na tela: a mesma leitura da linha (lista, cópia guardada e fila do aparelho) */
export type SituacaoInicio = "andamento" | "pausada" | "encerrada" | "a-fazer";

export interface GruposInicio<T> {
  /** A OS de agora: em andamento hoje; sem nenhuma, a próxima do dia. null = nada por fazer hoje */
  destaque: T | null;
  /** O destaque está em andamento (o botão é "Continuar"); false = é a próxima (antes de chegar, "Cheguei") */
  destaqueEmAndamento: boolean;
  parados: T[];
  depois: T[];
  encerradas: T[];
}

/**
 * Os grupos da tela. `hoje` e `anteriores` vêm na ordem da lista (horário). Uma OS de outro dia vai sempre para
 * Parado (mesmo correndo: ela é "de outro dia", e a de hoje vem antes); a segunda OS de hoje em andamento (OS
 * simultâneas) fica em Depois, com o estado dela.
 */
export function gruposDoInicio<T>(hoje: readonly T[], anteriores: readonly T[], situacao: (c: T) => SituacaoInicio): GruposInicio<T> {
  const sit = new Map<T, SituacaoInicio>();
  for (const c of [...hoje, ...anteriores]) sit.set(c, situacao(c));
  const emAndamento = hoje.find((c) => sit.get(c) === "andamento");
  const destaque = emAndamento ?? hoje.find((c) => sit.get(c) === "a-fazer") ?? null;
  return {
    destaque,
    destaqueEmAndamento: !!emAndamento,
    parados: [...hoje.filter((c) => sit.get(c) === "pausada"), ...anteriores.filter((c) => sit.get(c) !== "encerrada")],
    depois: hoje.filter((c) => c !== destaque && (sit.get(c) === "a-fazer" || sit.get(c) === "andamento")),
    encerradas: [...hoje, ...anteriores].filter((c) => sit.get(c) === "encerrada"),
  };
}

/** O próximo equipamento da OS: o primeiro da ordem do app ainda não resolvido (atendido e completo, ou não atendido) */
export function proximoEquipamento<E extends { resolvido?: boolean }>(lista: readonly E[] | null | undefined): E | null {
  return lista?.find((e) => !e.resolvido) ?? null;
}

/** O contador à direita do "Hoje": "2 serviços", "1 de 2 feitos", "2 serviços feitos". Sem serviço: null. */
export function contadorServicos(total: number, concluidas: number): string | null {
  if (!total) return null;
  if (!concluidas) return total === 1 ? "1 serviço" : `${total} serviços`;
  if (concluidas >= total) return total === 1 ? "1 serviço feito" : `${total} serviços feitos`;
  return `${concluidas} de ${total} feitos`;
}

const DIAS_LONGOS = ["Domingo", "Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sábado"];
const MESES_LONGOS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

/** A data pequena acima do "Hoje", no relógio de Brasília: "Sábado, 19 de dezembro" */
export function dataLongaBR(d: Date | number = new Date()): string {
  const p = partesBR(d);
  return `${DIAS_LONGOS[p.diaSemana]}, ${p.dia} de ${MESES_LONGOS[p.mes]}`;
}

/** "desde 10:30" (hoje) ou "desde 06/12" (outro dia), no relógio de Brasília */
export function desdeQuando(iso: string | null | undefined, agora: number = Date.now()): string | null {
  if (!iso) return null;
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return null;
  const a = partesBR(t);
  const h = partesBR(agora);
  if (a.ano === h.ano && a.mes === h.mes && a.dia === h.dia) return `desde ${horaBR(t)}`;
  return `desde ${String(a.dia).padStart(2, "0")}/${String(a.mes + 1).padStart(2, "0")}`;
}

/**
 * O motivo dentro da frase: "Pausada por chuva/condição do local", "Pausada por cliente ausente". O que já é uma
 * situação ("Aguardando aprovação do cliente") entra depois da vírgula: "Pausada, aguardando aprovação do cliente".
 * Sigla (duas maiúsculas no começo) fica como está.
 */
export function textoPausada(motivo: string | null | undefined): string {
  const m = (motivo ?? "").trim().replace(/\.+$/, "");
  if (!m) return "Pausada";
  const sigla = /^[A-ZÀ-Ý]{2}/.test(m);
  const minuscula = sigla ? m : m.charAt(0).toLocaleLowerCase("pt-BR") + m.slice(1);
  if (/^aguardando\b/i.test(m)) return `Pausada, ${minuscula}`;
  return `Pausada por ${minuscula}`;
}

/**
 * A linha do cartão em Parado: o motivo e desde quando, sem prazo nem "Atrasada" (o técnico não precisa do alarme;
 * o escritório vê o atraso). Pausada: "Pausada por chuva · desde 06/12"; de outro dia sem pausa: "Em andamento ·
 * desde 06/12" (ou "Começou em 06/12" sem a hora do início).
 */
export function linhaParado(
  c: { pausa?: { motivo: string; inicio: string } | null; iniciadaEm?: string | null; dia?: string | null },
  pausada: boolean,
  agora: number = Date.now(),
): { texto: string; pausada: boolean } {
  if (pausada && c.pausa) {
    const desde = desdeQuando(c.pausa.inicio, agora);
    return { texto: desde ? `${textoPausada(c.pausa.motivo)} · ${desde}` : textoPausada(c.pausa.motivo), pausada: true };
  }
  if (pausada) return { texto: "Pausada", pausada: true };
  const desde = desdeQuando(c.iniciadaEm, agora);
  if (desde) return { texto: `Em andamento · ${desde}`, pausada: false };
  if (c.dia) {
    const [, m, d] = c.dia.split("-");
    return { texto: `Começou em ${d}/${m}`, pausada: false };
  }
  return { texto: "Em andamento", pausada: false };
}

/** A lista guardada passou deste tempo sem atualizar: o aviso discreto pede para puxar (o app atualiza sozinho ao voltar) */
export const LISTA_VELHA_MS = 60 * 60_000;
export const listaVelha = (baixadoEm: number | null | undefined, agora: number = Date.now()) => !!baixadoEm && agora - baixadoEm > LISTA_VELHA_MS;

/* ───────── o local na tela inicial ───────── */

const semAcento = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
const semTravessaoLocal = (t: string) => t.replace(/\s+[—–-]\s+/g, ", ").trim();

/**
 * A cidade do cartão: a que o servidor manda e, nas listas guardadas antes dela, a do fim do endereço em linha
 * ("Rua X, 10 — Centro, Goiânia/GO" → "Goiânia"; lib/tecnico/cartao › enderecoEmLinha).
 */
export function cidadeDoCartao(c: { cidade?: string | null; endereco?: string | null }): string | null {
  const direta = (c.cidade ?? "").trim();
  if (direta) return direta;
  const partes = (c.endereco ?? "").split(" — ");
  if (partes.length < 2) return null;
  const ultima = partes[partes.length - 1].split(",").pop()!.trim();
  const cidade = ultima.replace(/\/[A-Za-z]{2}$/, "").trim();
  return cidade || null;
}

/**
 * PARA ONDE o técnico vai (pedido de 20/12 sobre a direção A): o LOCAL é o nome da unidade quando ela tem nome próprio
 * ("Escola Estadual Centro" de um órgão contratante, que não aparece); a unidade que só leva o nome da cidade (ou sem
 * nome) não diz o lugar, e aí o local é o cliente ("Indústria Alfa"). A cidade vai menor, ao lado, quando é outra
 * coisa que o local. Sem nada: o endereço. "Exibir dados do cliente" desligado: nada (o servidor já não manda).
 */
export function localDoInicio(
  c: { unidade: string | null; cliente: string; endereco: string; cidade?: string | null },
  verDados: boolean,
): { lugar: string | null; cidade: string | null } {
  if (!verDados) return { lugar: null, cidade: null };
  const cidade = cidadeDoCartao(c);
  const unidade = (c.unidade ?? "").trim();
  const cliente = (c.cliente ?? "").trim();
  const unidadeEhCidade = !unidade || (!!cidade && semAcento(unidade) === semAcento(cidade));
  const lugar = (unidadeEhCidade ? cliente || unidade : unidade) || semTravessaoLocal(c.endereco ?? "") || null;
  return { lugar, cidade: cidade && lugar && semAcento(cidade) !== semAcento(lugar) ? cidade : null };
}
