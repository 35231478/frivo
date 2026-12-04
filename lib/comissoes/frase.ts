/**
 * Configurações › Comissões: a regra em linguagem natural ("5% sobre serviços recebidos, para o vendedor").
 * Só TEXTO da tela: o motor (lib/comissoes/regras, servidor) não usa nada daqui, e o histórico das comissões continua
 * gravando `descricaoDaRegra`.
 */
import { ROTULO_QUANDO, ROTULO_QUANDO_EXECUTOR, ROTULO_TIPO_CONTRATO, descricaoDoVencimento, textoDosMeses, type Quando, type QuandoExecutor, type RegraComissao, type VencimentoFechamento } from "./regras";

import { nomeDoEquipamento } from "@/lib/equipamento-descricao";
import { marcaInformada } from "@/lib/portal/equipamentos";

type Nomes ={ pessoa?: string | null; cargo?: string | null; servico?: string | null };

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }).replace(/\s/g, " ");
const pct = (v: number) => `${v.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;

/** O particípio do gatilho da empresa: "recebidos", "aprovados", "concluídos" (o técnico: "concluídos", "aceitos") */
const PARTICIPIO: Record<Quando, string> = { RECEBIMENTO: "recebidos", APROVACAO: "aprovados", CONCLUSAO_OS: "concluídos" };
const PARTICIPIO_EXECUTOR: Record<QuandoExecutor, string> = { CONCLUSAO_OS: "concluídos", ACEITE: "aceitos pelo cliente", RECEBIMENTO: "recebidos" };

/** O alvo da regra: "serviços", "serviços da categoria Instalação", "o serviço Limpeza", "peças", "contratos de Locação". */
function alvo(r: RegraComissao, nomes: Nomes): string {
  switch (r.sobreTipo) {
    case "CATEGORIA": return `serviços da categoria ${r.categoria ?? ""}`.trim();
    case "SERVICO": return `o serviço ${nomes.servico ?? "escolhido"}`;
    case "PECAS": return "peças";
    case "CONTRATOS": return r.tipoContrato ? `contratos de ${ROTULO_TIPO_CONTRATO[r.tipoContrato]}` : "contratos";
    default: return "serviços";
  }
}

/** Para quem: "para o vendedor", "para o técnico", "para Ana (vendedora)", "para o cargo Vendedores". */
function para(r: RegraComissao, nomes: Nomes): string {
  const papel = r.papel === "EXECUTOR" ? "técnico" : r.papel === "RESPONSAVEL" ? "responsável" : "vendedor";
  if (r.quemTipo === "PESSOA") return `para ${nomes.pessoa ?? "a pessoa"}, como ${papel}`;
  if (r.quemTipo === "CARGO") return `para o cargo ${nomes.cargo ?? "escolhido"}, como ${papel}`;
  return `para o ${papel}`;
}

/**
 * A regra numa frase. `quando`/`executorQuando` (da configuração da empresa) entram no particípio:
 * "5% sobre serviços recebidos, para o vendedor" · "R$ 15,00 por equipamento atendido, para o técnico" ·
 * "8% das mensalidades de contratos, nos 3 primeiros meses, para o vendedor".
 */
export function fraseDaRegra(r: RegraComissao, nomes: Nomes = {}, gatilho: { quando?: Quando; executorQuando?: QuandoExecutor } = {}): string {
  const v = Number(r.valor);
  const quem = para(r, nomes);
  const executor = r.papel === "EXECUTOR";
  const part0 = executor ? PARTICIPIO_EXECUTOR[gatilho.executorQuando ?? "CONCLUSAO_OS"] : PARTICIPIO[gatilho.quando ?? "RECEBIMENTO"];
  // "peças recebidas" (feminino); o resto é masculino
  const part = r.sobreTipo === "PECAS" ? part0.replace(/os\b/, "as") : part0;
  const oQue = alvo(r, nomes);
  // "o serviço Limpeza" não leva particípio no plural
  const comPart = r.sobreTipo === "SERVICO" ? oQue : `${oQue} ${part}`;
  switch (r.base) {
    case "PERC_LUCRO": return `${pct(v)} do lucro sobre ${comPart}, ${quem}`;
    case "FIXO_ITEM": return executor
      ? `${brl(v)} por equipamento atendido em ${oQue}, ${quem}`
      : `${brl(v)} por item de ${comPart}, ${quem}`;
    case "PERC_MENSALIDADE": return `${pct(v)} das mensalidades de ${oQue}, ${textoDosMeses(r.meses)}, ${quem}`;
    case "FIXO_CONTRATO": return `${brl(v)} por ${oQue === "contratos" ? "contrato fechado" : `contrato fechado (${oQue})`}, ${quem}`;
    default: return `${pct(v)} sobre ${comPart}, ${quem}`;
  }
}

/** O resumo do pagamento numa linha por assunto (o card "Pagamento" da tela). */
export function resumoDoPagamento(c: {
  quando: Quando; liquidaImpostos: boolean; vencimento: VencimentoFechamento; executorQuando: QuandoExecutor; retornoDias: number; tiposRetorno: string[]; renovacaoGera: boolean;
}, temExecutor: boolean, nTetos: number): { rotulo: string; valor: string }[] {
  return [
    { rotulo: "Vendedor", valor: `${ROTULO_QUANDO[c.quando]}${c.liquidaImpostos ? " · base sem o ISS" : ""}` },
    ...(temExecutor ? [{ rotulo: "Técnico", valor: `${ROTULO_QUANDO_EXECUTOR[c.executorQuando]}${c.retornoDias > 0 && c.tiposRetorno.length > 0 ? ` · retorno em ${c.retornoDias} dias` : ""}` }] : []),
    { rotulo: "Vencimento", valor: descricaoDoVencimento(c.vencimento) },
    { rotulo: "Contratos", valor: c.renovacaoGera ? "A renovação também gera" : "Só o fechamento gera" },
    { rotulo: "Teto mensal", valor: nTetos === 0 ? "Sem teto" : nTetos === 1 ? "1 teto" : `${nTetos} tetos` },
  ];
}

/**
 * O equipamento na linha do extrato ("Limpeza — Split da recepção"): o nome, como em todo o sistema (nomeDoEquipamento).
 * Antes era nome + marca + modelo, e a importação que pôs "Não informada" na marca e copiou o nome no modelo saía
 * "Split HW 18.000 Btu Não informada Split HW 18.000 Btu". Sem nome, a marca de verdade (a de enchimento não entra).
 */
export function equipamentoNoExtrato(e: Parameters<typeof nomeDoEquipamento>[0]): string {
  return nomeDoEquipamento({ ...e, marca: marcaInformada(e.marca) });
}

/** Os papéis com regra ativa que valem para a pessoa (pessoa, cargo ou todos) */
export interface PapeisDaPessoa { vendedor: boolean; executor: boolean }

/**
 * "Minhas comissões" vazio: de onde a comissão dela vai nascer. Quem tem regra de Executor (o técnico) conclui
 * equipamento; quem tem de Vendedor aprova orçamento; os dois (ou nenhum conhecido), o texto que serve aos dois.
 */
export function textoSemComissao(p: PapeisDaPessoa | null | undefined): string {
  if (p?.executor && !p.vendedor) return "Nenhuma comissão ainda. Ela nasce quando você conclui um equipamento com o relatório completo.";
  if (p?.vendedor && !p.executor) return "Nenhuma comissão ainda. Ela nasce quando um orçamento seu é aprovado.";
  return "Nenhuma comissão ainda. Ela nasce do seu trabalho: orçamento seu aprovado ou equipamento concluído com o relatório completo.";
}
