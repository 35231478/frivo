/**
 * NOVA TELA INICIAL do app do técnico (Meu dia, direção A escolhida pelo Edione, 20/12): o técnico abre e sabe na hora
 * o que fazer agora. As contas puras da tela (components/tecnico/inicio-dia):
 *  - o CARTÃO DE DESTAQUE é a OS de hoje em andamento; sem nenhuma, a próxima do dia (a primeira por fazer);
 *  - PARADO: as OS de hoje pausadas e as de dias anteriores, com o motivo e desde quando (sem "Atrasada" em vermelho);
 *  - FALTA COMPLETAR: as registradas depois de feitas que ainda não puderam ser concluídas: nunca são a OS de agora;
 *  - DEPOIS: as outras OS de hoje ainda por fazer; ENCERRADAS: as concluídas e canceladas, no fim.
 * A OS de hoje vem sempre antes das paradas.
 */
import { agoraMs } from "@/lib/tecnico/relogio";
import { chaveDiaBR, horaBR, partesBR } from "@/lib/fuso";
import { diaMais } from "@/lib/periodo";
import { MOTIVO_REABERTA } from "@/lib/pausas/regras";

/** Como cada OS entra na tela: a mesma leitura da linha (lista, cópia guardada e fila do aparelho) */
export type SituacaoInicio = "andamento" | "pausada" | "completar" | "encerrada" | "a-fazer";

export interface GruposInicio<T> {
  /** A OS de agora: em andamento hoje; sem ela, a que atravessou a meia-noite; sem nenhuma, a próxima do dia. null = nada por fazer hoje */
  destaque: T | null;
  /** O destaque está em andamento (o botão é "Continuar"); false = é a próxima (antes de chegar, "Cheguei") */
  destaqueEmAndamento: boolean;
  parados: T[];
  /** O serviço já foi feito e a OS foi registrada depois: falta o que o checklist ou as fotos pedem */
  completar: T[];
  depois: T[];
  encerradas: T[];
}

/**
 * Os grupos da tela. `hoje` e `anteriores` vêm na ordem da lista (horário). Uma OS de outro dia vai para Parado, menos a
 * que `atravessou` a meia-noite (`atravessouMeiaNoite`: chegou às 23:58, já são 00:02): essa continua a OS de agora, à
 * frente da próxima de hoje. A em andamento há mais dias, esquecida, fica em Parado. A segunda OS de hoje em andamento (OS
 * simultâneas) fica em Depois, com o estado dela.
 */
export function gruposDoInicio<T>(hoje: readonly T[], anteriores: readonly T[], situacao: (c: T) => SituacaoInicio, atravessou: (c: T) => boolean = () => false): GruposInicio<T> {
  const sit = new Map<T, SituacaoInicio>();
  for (const c of [...hoje, ...anteriores]) sit.set(c, situacao(c));
  const emAndamento = hoje.find((c) => sit.get(c) === "andamento");
  const continua = emAndamento ? undefined : anteriores.find((c) => ["andamento", "a-fazer"].includes(sit.get(c)!) && atravessou(c));
  const destaque = emAndamento ?? continua ?? hoje.find((c) => sit.get(c) === "a-fazer") ?? null;
  return {
    destaque,
    destaqueEmAndamento: !!emAndamento || (!!continua && sit.get(continua) === "andamento"),
    parados: [...hoje.filter((c) => sit.get(c) === "pausada"), ...anteriores.filter((c) => c !== continua && !["encerrada", "completar"].includes(sit.get(c)!))],
    completar: [...anteriores, ...hoje].filter((c) => sit.get(c) === "completar"),
    depois: hoje.filter((c) => c !== destaque && (sit.get(c) === "a-fazer" || sit.get(c) === "andamento")),
    encerradas: [...hoje, ...anteriores].filter((c) => sit.get(c) === "encerrada"),
  };
}

/** A visita começou (ou o técnico chegou) ontem ou hoje, no relógio de Brasília: é o mesmo atendimento, não uma OS esquecida */
export function atravessouMeiaNoite(comecou: string | null | undefined, agora: number = agoraMs()): boolean {
  if (!comecou || Number.isNaN(Date.parse(comecou))) return false;
  return chaveDiaBR(comecou) >= diaMais(chaveDiaBR(agora), -1);
}

/**
 * A linha discreta das OS que ninguém iniciou (24/12): "OS-1329, não iniciada ontem", "2 OS não iniciadas ontem"; de
 * antes de ontem (na segunda-feira, as de sexta), com o dia: "OS-1329, não iniciada em 08/01", "3 OS não iniciadas desde 08/01".
 */
export function textoNaoIniciadas(lista: readonly { osNumero: string; dia?: string | null }[], hoje: string): string | null {
  if (!lista.length) return null;
  const dias = [...new Set(lista.map((c) => c.dia ?? ""))].sort();
  const ontem = dias.length === 1 && dias[0] === diaMais(hoje, -1);
  const data = dias[0].split("-").reverse().slice(0, 2).join("/");
  if (lista.length === 1) return `${lista[0].osNumero}, não iniciada ${ontem ? "ontem" : `em ${data}`}`;
  return `${lista.length} OS não iniciadas ${ontem ? "ontem" : `${dias.length > 1 ? "desde" : "em"} ${data}`}`;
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
export function dataLongaBR(d: Date | number = agoraMs()): string {
  const p = partesBR(d);
  return `${DIAS_LONGOS[p.diaSemana]}, ${p.dia} de ${MESES_LONGOS[p.mes]}`;
}

/** "desde 10:30" (hoje) ou "desde 06/12" (outro dia), no relógio de Brasília */
export function desdeQuando(iso: string | null | undefined, agora: number = agoraMs()): string | null {
  if (!iso) return null;
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return null;
  const a = partesBR(t);
  const h = partesBR(agora);
  if (a.ano === h.ano && a.mes === h.mes && a.dia === h.dia) return `desde ${horaBR(t)}`;
  return `desde ${String(a.dia).padStart(2, "0")}/${String(a.mes + 1).padStart(2, "0")}`;
}

const comecoMinusculo = (t: string) => (/^[A-ZÀ-Ý]{2}/.test(t) ? t : t.charAt(0).toLocaleLowerCase("pt-BR") + t.slice(1));

/**
 * O motivo dentro da frase: "Pausada por chuva/condição do local", "Pausada por cliente ausente". O que já é uma
 * situação ("Aguardando aprovação do cliente") entra depois da vírgula: "Pausada, aguardando aprovação do cliente".
 * Sigla (duas maiúsculas no começo) fica como está. O motivo "Outro" traz o que o técnico escreveu ("Pausada: aparelho
 * retirado para limpeza na oficina"): no dia seguinte, "outro motivo" não dizia nada.
 */
export function textoPausada(motivo: string | null | undefined, escrito?: string | null): string {
  const m = (motivo ?? "").trim().replace(/\.+$/, "");
  if (!m) return "Pausada";
  // 23/12: o motivo "Outro" virava "Pausada por outro", que se lê como outra pessoa
  if (/^outros?( motivos?)?$/i.test(m)) {
    const texto = (escrito ?? "").replace(/\s+/g, " ").trim().replace(/\.+$/, "");
    return texto ? `Pausada: ${comecoMinusculo(texto)}` : "Pausada por outro motivo";
  }
  // OS reaberta: o motivo de quem reabriu, para ler antes de "Retomar"
  const reabertura = m === MOTIVO_REABERTA && (escrito ?? "").replace(/\s+/g, " ").trim().replace(/\.+$/, "");
  if (reabertura) return `OS reaberta: ${comecoMinusculo(reabertura)}`;
  const minuscula = comecoMinusculo(m);
  if (/^aguardando\b/i.test(m)) return `Pausada, ${minuscula}`;
  // "Retirado para a oficina": o que aconteceu com o aparelho, não a causa
  if (/^(retirad|levad)[oa]s?\b/i.test(m)) return `Pausada: ${minuscula}`;
  return `Pausada por ${minuscula}`;
}

/**
 * A linha do cartão em Parado: o motivo e desde quando, sem prazo nem "Atrasada" (o técnico não precisa do alarme;
 * o escritório vê o atraso). Pausada: "Pausada por chuva · desde 06/12"; de outro dia sem pausa: "Em andamento ·
 * desde 06/12" (ou "Começou em 06/12" sem a hora do início).
 */
export function linhaParado(
  c: { pausa?: { motivo: string; inicio: string; observacao?: string | null } | null; iniciadaEm?: string | null; dia?: string | null },
  pausada: boolean,
  agora: number = agoraMs(),
): { texto: string; pausada: boolean } {
  if (pausada && c.pausa) {
    const desde = desdeQuando(c.pausa.inicio, agora);
    return { texto: desde ? `${textoPausada(c.pausa.motivo, c.pausa.observacao)} · ${desde}` : textoPausada(c.pausa.motivo, c.pausa.observacao), pausada: true };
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

/** Nome de unidade que não diz o lugar: "Principal", "Matriz", "Sede", "Unidade 1", "Filial 2"… */
const GENERICOS = new Set(["principal", "matriz", "sede", "filial", "unidade", "unica", "padrao", "escritorio", "loja", "geral", "central",
  "unidade principal", "unidade unica", "unidade padrao", "sede principal", "unidade matriz", "unidade sede", "loja principal"]);
export function unidadeGenerica(nome: string | null | undefined): boolean {
  const n = semAcento(nome ?? "").replace(/[.\-_/]+/g, " ").replace(/\s+/g, " ").trim();
  if (!n) return true;
  return GENERICOS.has(n) || /^(unidade|filial|loja|sede|matriz|bloco|predio|escritorio)\s*(n[ºo°]?\s*)?\d+$/.test(n) || /^\d+$/.test(n);
}

/**
 * PARA ONDE o técnico vai (print real de 20/12, OS-4480: o cartão mostrava só "Principal"):
 *  - a linha principal é o CLIENTE, como no resto do app (nome fantasia, senão o nome);
 *  - a UNIDADE entra depois só quando ajuda: o cliente tem mais de uma unidade, ou o nome dela não é genérico
 *    (Principal, Matriz, Sede, Unidade 1… não entram); a unidade que só repete a cidade ou o cliente também não;
 *  - a CIDADE vai menor, ao lado, quando é outra coisa que o cliente e a unidade.
 * Sem cliente (cartão antigo ou cadastro incompleto): a unidade ou o endereço no lugar dele.
 * "Exibir dados do cliente" desligado: nada (o servidor já não manda).
 */
export function localDoInicio(
  c: { unidade: string | null; cliente: string; endereco: string; cidade?: string | null; variasUnidades?: boolean },
  verDados: boolean,
): { cliente: string | null; unidade: string | null; cidade: string | null } {
  if (!verDados) return { cliente: null, unidade: null, cidade: null };
  const cidade = cidadeDoCartao(c);
  const igual = (a: string | null, b: string | null) => !!a && !!b && semAcento(a) === semAcento(b);
  const nomeUnidade = (c.unidade ?? "").trim() || null;
  const cliente = (c.cliente ?? "").trim() || nomeUnidade || semTravessaoLocal(c.endereco ?? "") || null;
  const mostraUnidade = !!nomeUnidade && (c.variasUnidades === true || !unidadeGenerica(nomeUnidade)) && !igual(nomeUnidade, cidade) && !igual(nomeUnidade, cliente);
  const unidade = mostraUnidade ? nomeUnidade : null;
  return { cliente, unidade, cidade: cidade && !igual(cidade, cliente) && !igual(cidade, unidade) ? cidade : null };
}

/** Cabe numa linha só ("Crm · Goiânia")? Senão o cliente numa linha e a unidade com a cidade na outra (sem cortar) */
export function localNumaLinha(l: { cliente: string | null; unidade: string | null; cidade: string | null }, limite: number): boolean {
  return [l.cliente, l.unidade, l.cidade].filter(Boolean).join(" · ").length <= limite;
}
