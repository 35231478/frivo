import { confirmar, toast } from "@/components/ui/avisos";
import { avisoDoLancado, lerLancado } from "@/components/folha/reabrir-folha";

/** A pergunta antes de fechar: o mês já fechado é refeito (a foto anterior é substituída) */
const pergunta = (rotulo: string, jaFechado: boolean) => jaFechado
  ? `${rotulo} já foi fechado. Refazer a foto com os dados de agora? A anterior é substituída.`
  : `Fechar ${rotulo}? Grava a foto do custo (o histórico não muda) e trava os lançamentos do mês.`;

/**
 * Fecha a folha do mês sem gerar as contas (Folha do mês › Mais opções): pergunta, grava a foto do custo e avisa por toast.
 * Devolve o erro do servidor e se fechou (desistir na pergunta: nada acontece).
 */
export async function fecharNoServidor(competencia: string, rotulo: string, jaFechado: boolean): Promise<{ erro: string | null; feito: boolean }> {
  // Refazer com a folha já lançada: a pergunta diz quantas contas existem e que elas não mudam
  if (!(await confirmar({ titulo: "Fechar o mês", mensagem: pergunta(rotulo, jaFechado) + (jaFechado ? avisoDoLancado(await lerLancado(competencia)) : ""), confirmarTexto: "Fechar o mês" }))) return { erro: null, feito: false };
  try {
    const r = await fetch("/api/folha/fechar-mes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ competencia }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) return { erro: d.erro ?? "Não foi possível fechar o mês. Tente de novo.", feito: false };
    const n = Number(d.colaboradores ?? 0);
    const comDados = Number(d.comDados ?? n);
    const quantos = n === 1 ? "1 colaborador" : `${n} colaboradores`;
    // quem está sem salário entra na foto com custo zero: os dois números juntos para não parecer erro
    const detalhe = comDados === n ? "" : ` (${comDados} com dados)`;
    toast(`${rotulo} fechado: ${quantos}${detalhe} na foto do mês.`);
    return { erro: null, feito: true };
  } catch {
    return { erro: "Sem conexão. Tente de novo.", feito: false };
  }
}

/** FIN-104: sem nenhum colaborador com salário, fechar congelaria o mês em zero */
export const MOTIVO_SEM_DADOS = "Nenhum colaborador tem salário ou dados de folha. Preencha antes de fechar: a foto do mês sairia zerada.";
