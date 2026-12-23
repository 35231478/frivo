/**
 * Frivo IA: os ALERTAS do painel do topo (comparação com o Conta Azul, docs/frivo-ia/diferencas-conta-azul.csv).
 * Regra pura: o texto de cada alerta, os botões que o resolvem, a ordem, a contagem do ícone e o dispensar.
 *
 * O número e o destino são os das telas (lib/ia/alertas-server usa as mesmas consultas do painel de Pendências): o
 * botão abre a lista já filtrada com a mesma quantidade do alerta. Nada aqui usa o modelo nem grava em outro lugar.
 *
 * DISPENSAR vale enquanto não chegar nada NOVO: a assinatura guarda a quantidade e o registro mais recente. Resolver
 * parte não traz o alerta de volta; um registro novo traz. Não vence no fim do dia (o lido do sino, sim). Guardado por
 * pessoa em preferencias_usuario (chave `frivo-ia:alertas`), então vale em qualquer aparelho.
 */
import { z } from "zod";
import { formatarMoeda } from "@/lib/utils";
import { DIAS_AVISO_CERTIFICADO } from "@/lib/nfse/regras";

export const CHAVE_ALERTAS_IA = "frivo-ia:alertas";
/** Documento importado parado há mais que isto vira alerta (o mesmo prazo do Conta Azul) */
export const DIAS_DOCUMENTO_PARADO = 7;

/** Os alertas, na ordem do painel (os vermelhos sobem: ver ordenarAlertas) */
export const IDS_ALERTA = [
  "receberVencidas", "pagarVencidas", "certificadoDigital", "certificadoBanco", "notasComFalha", "receitasSemNota",
  "documentosParados", "notasSemDespesa", "despesasDuplicadas", "contratosVencendo",
] as const;
export type IdAlerta = (typeof IDS_ALERTA)[number];
export const ehIdAlerta = (v: unknown): v is IdAlerta => (IDS_ALERTA as readonly unknown[]).includes(v);

export interface BotaoAlerta { rotulo: string; href: string }

/** O que o servidor achou de um alerta (quantidade zero = o alerta não existe) */
export interface DadoAlerta {
  id: IdAlerta;
  quantidade: number;
  /** Soma em reais, quando faz sentido e a pessoa vê valores */
  total?: number;
  /** Dias até vencer (certificados): negativo = vencido */
  dias?: number;
  /** Validade do certificado, já como a tela mostra (dd/mm/aaaa) */
  validade?: string;
  /** O registro mais recente: outro registro com a mesma quantidade é novidade */
  recente?: string | null;
  /** Os destinos (o primeiro é o que resolve); vazio = a pessoa vê o alerta, sem botão */
  botoes: BotaoAlerta[];
}

export interface AlertaIA {
  id: IdAlerta;
  titulo: string;
  texto: string;
  tom: "atrasado" | "atencao";
  botoes: BotaoAlerta[];
  assinatura: string;
  dispensado: boolean;
}

const n = (q: number, um: string, varios: string) => `${q.toLocaleString("pt-BR")} ${q === 1 ? um : varios}`;
const reais = (d: DadoAlerta) => (d.total ? `, ${formatarMoeda(d.total)} no total` : "");

/** O título e a explicação: o que aconteceu e o que fazer, em uma ou duas frases curtas */
const TEXTOS: Record<IdAlerta, (d: DadoAlerta) => { titulo: string; texto: string; tom: AlertaIA["tom"] }> = {
  receberVencidas: (d) => ({
    titulo: "Recebimentos em atraso", tom: "atrasado",
    texto: `${n(d.quantidade, "conta a receber vencida", "contas a receber vencidas")}${reais(d)}. Dar baixa no que já entrou e cobrar o restante.`,
  }),
  pagarVencidas: (d) => ({
    titulo: "Pagamentos em atraso", tom: "atrasado",
    texto: `${n(d.quantidade, "conta a pagar vencida", "contas a pagar vencidas")}${reais(d)}. Dar baixa no que já foi pago.`,
  }),
  certificadoDigital: (d) => (d.dias! < 0
    ? { titulo: "Certificado digital vencido", tom: "atrasado", texto: `Venceu em ${d.validade}. Sem ele, a nota fiscal não é emitida.` }
    : { titulo: "Certificado digital vencendo", tom: "atencao", texto: `Vence em ${d.validade}. Depois disso, a nota fiscal não é emitida.` }),
  certificadoBanco: (d) => (d.dias! < 0
    ? { titulo: "Certificado do banco vencido", tom: "atrasado", texto: `Venceu em ${d.validade}. Sem ele, o boleto não é emitido.` }
    : { titulo: "Certificado do banco vencendo", tom: "atencao", texto: `Vence em ${d.validade}. Depois disso, o boleto não é emitido.` }),
  notasComFalha: (d) => ({
    titulo: "NFS-e com problema", tom: "atrasado",
    texto: `${n(d.quantidade, "nota não foi autorizada", "notas não foram autorizadas")}. Corrigir os dados e emitir de novo.`,
  }),
  receitasSemNota: (d) => ({
    titulo: "Receita sem nota fiscal", tom: "atencao",
    texto: `${n(d.quantidade, "fatura liberada ainda sem NFS-e", "faturas liberadas ainda sem NFS-e")}${reais(d)}.`,
  }),
  documentosParados: (d) => ({
    titulo: "Documentos importados sem revisão", tom: "atencao",
    texto: `${n(d.quantidade, "documento espera", "documentos esperam")} há mais de ${DIAS_DOCUMENTO_PARADO} dias para virar despesa ou ser descartado.`,
  }),
  notasSemDespesa: (d) => ({
    titulo: "Notas recebidas sem despesa", tom: "atencao",
    texto: `${n(d.quantidade, "nota de fornecedor ainda não está", "notas de fornecedores ainda não estão")} em Contas a pagar${reais(d)}.`,
  }),
  despesasDuplicadas: (d) => ({
    titulo: "Despesas possivelmente em dobro", tom: "atencao",
    texto: `${n(d.quantidade, "grupo de despesas tem", "grupos de despesas têm")} o mesmo fornecedor, valor e vencimento. Conferir antes de pagar.`,
  }),
  contratosVencendo: (d) => ({
    titulo: "Contratos vencendo", tom: "atencao",
    texto: `${n(d.quantidade, "contrato chega", "contratos chegam")} ao fim da vigência em breve. Renovar ou encerrar.`,
  }),
};

/** O certificado só vira alerta vencido ou dentro do prazo do aviso */
export const certificadoAvisa = (dias: number | null | undefined): dias is number => dias != null && dias <= DIAS_AVISO_CERTIFICADO;

/* ───────── Dispensar ───────── */

export const assinaturaDoAlerta = (d: Pick<DadoAlerta, "quantidade" | "recente">) => `${d.quantidade}:${d.recente ?? ""}`;

export type Dispensados = Partial<Record<IdAlerta, string>>;
const RE_ASSINATURA = /^\d{1,9}:.{0,180}$/;

/** O guardado, só com alertas que existem e assinaturas inteiras */
export function lerDispensados(v: unknown): Dispensados {
  if (!v || typeof v !== "object" || Array.isArray(v)) return {};
  const r: Dispensados = {};
  for (const [id, a] of Object.entries(v)) if (ehIdAlerta(id) && typeof a === "string" && RE_ASSINATURA.test(a)) r[id] = a;
  return r;
}

const partes = (a: string) => { const i = a.indexOf(":"); return { q: Number(a.slice(0, i)), id: a.slice(i + 1) }; };

/** O dispensado ainda cobre o alerta de agora? Menos registros que antes: sim. Mais, ou outro registro no topo: não. */
export function dispensadoCobre(guardada: string | undefined, agora: string): boolean {
  if (!guardada) return false;
  if (guardada === agora) return true;
  return partes(agora).q < partes(guardada).q;
}

/**
 * Parte foi resolvida: a assinatura guardada desce junto. Sem isto, quem dispensou com 10 e resolveu 7 só veria o
 * alerta de novo com o 11º; assim, o próximo registro novo já traz o alerta. O que sumiu de vez sai do guardado.
 * Devolve null quando nada mudou.
 */
export function acompanharQueda(guardado: Dispensados, dados: readonly DadoAlerta[], lidos: readonly IdAlerta[] = IDS_ALERTA): Dispensados | null {
  const novo: Dispensados = { ...guardado };
  let mudou = false;
  for (const id of Object.keys(guardado) as IdAlerta[]) {
    // Consulta que falhou (ou que a pessoa deixou de ver) não diz nada sobre o alerta: o guardado fica
    if (!lidos.includes(id)) continue;
    const d = dados.find((x) => x.id === id && x.quantidade > 0);
    if (!d) { delete novo[id]; mudou = true; continue; }
    const agora = assinaturaDoAlerta(d);
    if (agora !== guardado[id] && dispensadoCobre(guardado[id], agora)) { novo[id] = agora; mudou = true; }
  }
  return mudou ? novo : null;
}

export const corpoDispensar = z.object({
  id: z.enum(IDS_ALERTA),
  /** A assinatura que a tela mostrava; null = mostrar de novo */
  assinatura: z.string().regex(RE_ASSINATURA).nullable(),
}).strict();

/* ───────── Montar ───────── */

/** Os alertas da tela: os que existem, com o texto; os vermelhos primeiro e os dispensados no fim */
export function montarAlertas(dados: readonly DadoAlerta[], guardado: Dispensados): AlertaIA[] {
  const alertas = dados.filter((d) => d.quantidade > 0).map((d) => {
    const assinatura = assinaturaDoAlerta(d);
    return { id: d.id, ...TEXTOS[d.id](d), botoes: d.botoes, assinatura, dispensado: dispensadoCobre(guardado[d.id], assinatura) };
  });
  const peso = (a: AlertaIA) => (a.dispensado ? 200 : 0) + (a.tom === "atrasado" ? 0 : 100) + IDS_ALERTA.indexOf(a.id);
  return alertas.sort((a, b) => peso(a) - peso(b));
}

/** O número do ícone: um por alerta aberto (não a soma das contas) */
export const contarAlertas = (alertas: readonly Pick<AlertaIA, "dispensado">[]) => alertas.filter((a) => !a.dispensado).length;
export const textoContagem = (q: number) => (q > 9 ? "9+" : String(q));
export const rotuloDoIcone = (q: number) => (q > 0 ? `Frivo IA, ${n(q, "alerta", "alertas")}` : "Frivo IA");
