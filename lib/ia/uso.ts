/**
 * Frivo IA › uso por empresa (Configurações › Frivo IA): os rótulos e as contas puras da tela. A leitura do banco
 * fica em lib/ia/uso-server.ts. O custo é o que foi gravado em `ia_uso` a cada pergunta (dólar, tabela pública da
 * Anthropic): a tela mostra em US$, sem conversão para real, porque a cotação seria uma estimativa.
 */
import { partesBR } from "@/lib/fuso";

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

/** "dezembro de 2026": o mês (em Brasília) de um instante. */
export function rotuloMes(d: Date): string {
  const { ano, mes } = partesBR(d);
  return `${MESES[mes]} de ${ano}`;
}

const USD = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** "US$ 1,23". Abaixo de um centavo (e acima de zero), "menos de US$ 0,01": nunca arredonda um gasto para zero. */
export function formatarUsd(valor: number): string {
  if (valor > 0 && valor < 0.005) return `menos de ${USD.format(0.01)}`;
  return USD.format(valor);
}

export interface LinhaUsuarioIA { usuarioId: string; nome: string; perguntas: number; custoUsd: number }
export interface LinhaMesIA { inicio: Date; rotulo: string; perguntas: number; custoUsd: number }
export interface PerguntaIA { pergunta: string; nome: string; criadoEm: Date; sucesso: boolean }

export interface UsoIAMes {
  rotulo: string;
  perguntas: number;
  /** Perguntas que terminaram em erro (a IA fora do ar, limite, tempo): também contam como perguntas */
  comErro: number;
  custoUsd: number;
  pessoas: number;
  porUsuario: LinhaUsuarioIA[];
  /** O mês corrente e os 5 anteriores, do mais recente para o mais antigo */
  meses: LinhaMesIA[];
  ultimas: PerguntaIA[];
}

/** Quem mais perguntou primeiro; empate, quem gastou mais; depois o nome. */
export function ordenarUsuarios(linhas: LinhaUsuarioIA[]): LinhaUsuarioIA[] {
  return [...linhas].sort((a, b) => b.perguntas - a.perguntas || b.custoUsd - a.custoUsd || a.nome.localeCompare(b.nome, "pt-BR"));
}
