/**
 * COMANDO PELO WHATSAPP: o serviço já feito, com as fotos da conversa. Puro. A leitura, o cartão e o envio são os da tela
 * Serviço já feito (lib/os/ja-feita); aqui fica só o que a conversa tem de próprio: reconhecer o pedido, perguntar o que
 * falta, juntar as respostas e montar o resumo.
 */
import { normalizarFala as textoDaFala } from "@/lib/ia/contar";
import { normalizarFala } from "@/lib/ia/entender";
import { medicoesDitas } from "@/lib/ia/medicao-falada";
import { errosDoCartao, type CartaoJaFeita, type Lido, type OperacaoPronta } from "@/lib/os/ja-feita/cartao";
import type { Escolhivel, JaFeitaGuardada } from "@/lib/os/ja-feita/guardadas";
import { horasDitas, type CampoLido, type LeituraFala } from "@/lib/os/ja-feita/leitura";
import { escolhaTexto } from "./opcoes";
import { CORPO_MAX } from "./regras";

/** A foto recebida: fica na Meta até o Confirmar. `usadaPor`: o cartão que já a levou para uma OS */
export interface DadosFoto { tipo: "foto"; midiaId: string; usadaPor?: string }
/** O pedido de serviço já feito, do primeiro relato até a OS. `chave` e os ids das gravações não mudam: repetir não duplica */
export interface DadosJaFeito {
  tipo: "ja_feito";
  chave: string; fala: string; desde: string; leitura: LeituraFala; escolhas: Partial<Record<Escolhivel, string>>;
  pergunta?: { campo: Escolhivel; opcoes: string[] };
  cartao: CartaoJaFeita; linhas: string[]; vence: string;
  /** O tipo de OS pede equipamento e nenhum foi dito: a OS é registrada e não conclui */
  semEquipamento?: boolean;
  confirmadaEm?: string;
  fotos?: { id: string; clientId: string; midiaId: string }[];
  /** As gravações sem a imagem: ela é baixada na hora de subir */
  operacoes?: OperacaoPronta[];
  fotosForaDaOs?: number;
  envio?: Pick<JaFeitaGuardada, "os" | "respondidas" | "concluida" | "avisos">;
}
const comTipo = <T,>(v: unknown, tipo: string): T | null => (v && typeof v === "object" && (v as { tipo?: unknown }).tipo === tipo ? (v as T) : null);
export const lerFoto = (v: unknown) => comTipo<DadosFoto>(v, "foto");
export const lerJaFeito = (v: unknown) => comTipo<DadosJaFeito>(v, "ja_feito");

export const MAX_FOTOS_NA_CONVERSA = 20;
export const TITULO_JA_FEITO = "Serviço já feito";

/* ───────── a mensagem ───────── */

const DITO_FEITO = /\b(servicos? (ja )?feitos?|ja (fiz|fizemos|foi feit[oa]|foram feit[oa]s)|fiz|fizemos|foi feit[oa]|foram feit[oa]s)\b/;
const VERBO_FEITO = /\b(limp|troqu|troc|instal|consert|arrum|higieniz|lav|carregu|carreg|desentup|sold|recolh|atend|revis|substitu)(ei|amos|ou|aram|i|emos|imos|iu)\b/;
/** Outro pedido, ou dinheiro: não é o registro de um serviço */
const OUTRO_PEDIDO = /\b(abr[aei]\w*|fech[ae]\w*|nova os|orcament\w*|orca|boletos?|notas? fisca\w*|nfs?e?|pagament\w*|pagu?ei|cobranca|cobr[ae]\w*|fatur[ae]\w*)\b|\bos ?-? ?\d+/;

export const pedeOutraCoisa = (texto: string) => OUTRO_PEDIDO.test(normalizarFala(texto));
/** A mensagem conta um serviço feito? O verbo sozinho só vale com a hora dita ou com fotos já enviadas */
export function pedeJaFeito(texto: string, temFotos = false): boolean {
  const n = normalizarFala(texto);
  if (OUTRO_PEDIDO.test(n)) return false;
  return DITO_FEITO.test(n) || (VERBO_FEITO.test(n) && (temFotos || !!horasDitas(texto).inicio));
}
/** A resposta solta serve de descrição do serviço? Agradecimento e saudação, não */
export const pareceServico = (texto: string) => { const n = normalizarFala(texto); return n.split(" ").length > 1 && n.length >= 5 && !/\b(obrigad[oa]|valeu|bom dia|boa (tarde|noite)|ta bom|tudo bem|nao sei)\b/.test(n); };
/** "Fiz" é de quem escreve; "fizemos" não diz quem foi junto */
export const foiQuemEscreve = (fala: string) => /\b(eu|fiz)\b/.test(normalizarFala(fala));

/* ───────── a conversa ───────── */

const CAMPO_DA_LEITURA: Partial<Record<keyof LeituraFala, Escolhivel>> = { cliente: "cliente", local: "local", equipamentos: "equipamentos", tipo: "tipo", tecnico: "executor", equipe: "executor" };
/** A resposta completa ou corrige o que já foi dito: o campo novo entra no lugar do antigo, e a escolha antiga dele sai */
export function juntar(antes: Pick<DadosJaFeito, "leitura" | "escolhas">, nova: LeituraFala): Pick<DadosJaFeito, "leitura" | "escolhas"> {
  const escolhas = { ...antes.escolhas }, leitura: LeituraFala = { ...antes.leitura };
  // Outro técnico ou outra equipe: quem foi dito antes não soma
  if (nova.tecnico || nova.equipe) { delete leitura.tecnico; delete leitura.equipe; delete leitura.outros; }
  // Outro cliente: o local e o equipamento eram do anterior
  if (nova.cliente) { delete leitura.local; delete leitura.equipamentos; delete escolhas.local; delete escolhas.equipamentos; }
  for (const k of Object.keys(nova) as (keyof LeituraFala)[]) { const c = CAMPO_DA_LEITURA[k]; if (c) delete escolhas[c]; }
  return { leitura: { ...leitura, ...nova }, escolhas };
}

const ROTULO: Record<Escolhivel, string> = { cliente: "o cliente", local: "o local", equipamentos: "o equipamento", tipo: "o tipo de OS", executor: "quem fez" };
const ESCOLHIVEIS = Object.keys(ROTULO) as Escolhivel[];
/** Dois parecidos: pergunta um campo de cada vez, com as opções numeradas */
export function perguntar(opcoes: Lido["opcoes"]): { pergunta: NonNullable<DadosJaFeito["pergunta"]>; texto: string } | null {
  const campo = ESCOLHIVEIS.find((k) => opcoes[k]?.length);
  if (!campo) return null;
  const lista = opcoes[campo]!.slice(0, 10);
  return { pergunta: { campo, opcoes: lista }, texto: `Mais de uma opção para ${ROTULO[campo]}:\n${lista.map((o, i) => `${i + 1}. ${o}`).join("\n")}\nResponder com o número.` };
}
export const opcaoDita = (texto: string, p: DadosJaFeito["pergunta"]) => (p ? escolhaTexto(texto, p.opcoes) : null);

const FALTA: Partial<Record<CampoLido, string>> = { cliente: "cliente", tipo: "tipo de OS", servico: "o que foi feito", executor: "quem fez", dia: "o dia", inicio: "a hora de início", fim: "a hora de conclusão" };
/** O que impede o Confirmar: o que não foi dito, e o que foi dito e não vale (hora futura, fim antes do início) */
export function faltas(c: CartaoJaFeita, agora: Date): { dizer: string[]; recusas: string[] } {
  const erros = errosDoCartao(c, agora), dizer: string[] = [], recusas: string[] = [];
  for (const k of Object.keys(erros) as CampoLido[]) {
    if (k === "diaFim") continue;
    if ((k === "inicio" || k === "fim") && c[k]) recusas.push(erros[k]!); else if (FALTA[k]) dizer.push(FALTA[k]!);
  }
  return { dizer, recusas: [...new Set(recusas)] };
}

/* ───────── o resumo ───────── */

const dataCurta = (dia: string) => dia.split("-").reverse().slice(0, 2).join("/");
const numero = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 3 });
export function linhasDoJaFeito(c: CartaoJaFeita): string[] {
  const nome = (id: string) => c.nomes[id] ?? "";
  const horas = c.inicio && c.fim ? `, das ${c.inicio} às ${c.fim}${c.diaFim && c.diaFim !== c.dia ? ` de ${dataCurta(c.diaFim)}` : ""}` : "";
  return ([
    ["Cliente", nome(c.clienteId)], ["Local", nome(c.unidadeId)], [c.equipamentos.length > 1 ? "Equipamentos" : "Equipamento", c.equipamentos.map((e) => e.nome).join("; ")],
    ["Tipo de OS", nome(c.tipoOsId)], ["Serviço", c.descricao.trim().slice(0, 300)], ["Quem fez", c.tecnicos.map((t) => t.nome).join(", ")], ["Quando", c.dia && `${dataCurta(c.dia)}${horas}`],
    ["Material", c.materiais.map((x) => `${x.descricao}: ${numero(x.quantidade)} ${x.unidade}`).join("; ")],
  ] as const).filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`);
}
/** O que o Confirmar faz, dito antes dele. `aviso`: a empresa manda o relatório sozinho ao concluir */
export const oQueAcontece = (semEquipamento: boolean | undefined, aviso: boolean): string =>
  semEquipamento ? "Sem equipamento, a OS é registrada e fica em aberto. Para concluir, responder com o equipamento."
    : `A OS é concluída, salvo item obrigatório pendente. ${aviso ? "O relatório sai para o cliente." : "O cliente não é avisado."}`;
/** A medição fica no checklist, que a conversa não preenche: o que foi dito não some calado */
export function medicaoNaoLancada(fala: string): string[] {
  const ditas = medicoesDitas(textoDaFala(fala));
  return ditas.length ? [`Medição não lançada: ${ditas.slice(0, 6).join("; ")}${ditas.length > 6 ? ` e mais ${ditas.length - 6}` : ""}. Para lançar, cancelar aqui e usar a tela Serviço já feito.`] : [];
}
const fotosNoTexto = (n: number) => (n >= MAX_FOTOS_NA_CONVERSA ? `Fotos: ${n}, o limite por pedido. As outras ficam de fora.` : n ? `Fotos: ${n}. As enviadas antes do Confirmar também entram.` : "Sem foto. As enviadas antes do Confirmar entram na OS.");

export function textoDoJaFeito(linhas: string[], o: { fotos: number; fim: string[] }): string {
  const fim = [fotosNoTexto(o.fotos), ...o.fim].join("\n"), corpo = [`*${TITULO_JA_FEITO}*`, ...linhas].join("\n"), sobra = CORPO_MAX - fim.length - 2;
  return `${corpo.length > sobra ? `${corpo.slice(0, sobra - 1)}…` : corpo}\n\n${fim}`;
}
export const textoDasFaltas = (f: ReturnType<typeof faltas>, avisos: string[]): string[] =>
  [...avisos, ...f.recusas, ...(f.dizer.length ? [`Falta informar: ${f.dizer.join(", ")}.`] : [])];

/** O que ficou gravado. O que não entrou é dito, com o motivo do servidor */
export function textoDoRegistro(d: DadosJaFeito): string {
  const e = d.envio, fora = d.fotosForaDaOs ?? 0, n = (d.fotos?.length ?? 0) - fora, avisos = [...new Set(e?.avisos ?? [])];
  return [
    `${e?.os?.numero} registrada${e?.concluida ? " e concluída" : ""}${n > 0 && !avisos.length ? `, com ${n} foto${n > 1 ? "s" : ""}` : ""}.`,
    ...(e?.concluida ? [] : ["A OS não foi concluída."]), ...avisos,
    ...(fora > 0 ? [`${fora === 1 ? "1 foto não entrou" : `${fora} fotos não entraram`}. Anexar pela OS.`] : []),
  ].join(" ");
}
