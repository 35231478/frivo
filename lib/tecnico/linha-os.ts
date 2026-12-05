/**
 * O MEU DIA em lista (piloto do padrão visual do app, docs/padrao-visual-app-tecnico.md): as regras puras do
 * cabeçalho e da linha da OS. Rótulo e número, sem frase; a cor só diz o estado.
 */
import { partesBR } from "@/lib/fuso";
import { prazoParaOTecnico } from "@/lib/os/prazo-execucao";
import type { EstadoCartao } from "@/lib/tecnico/chegada";

const DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

/** A data curta do cabeçalho, no dia de Brasília: "Sex, 4 dez". */
export function dataCurtaBR(d: Date | number = new Date()): string {
  const p = partesBR(d);
  return `${DIAS[p.diaSemana]}, ${p.dia} ${MESES[p.mes]}`;
}

/** A data curta de um dia já em chave "AAAA-MM-DD" (o dia civil de Brasília, sem conta de fuso): "Sáb, 5 dez". */
export function dataCurtaDaChave(chave: string): string {
  const [a, m, d] = chave.split("-").map(Number);
  return `${DIAS[new Date(Date.UTC(a, m - 1, d)).getUTCDay()]}, ${d} ${MESES[m - 1]}`;
}

/** O contador do cabeçalho: "3 OS", "3 OS, 1 concluída", "3 OS, todas concluídas". Sem OS: null. */
export function contadorDoDia(total: number, concluidas: number): string | null {
  if (!total) return null;
  if (!concluidas) return `${total} OS`;
  if (concluidas >= total) return total === 1 ? "1 OS, concluída" : `${total} OS, todas concluídas`;
  return `${total} OS, ${concluidas} concluída${concluidas > 1 ? "s" : ""}`;
}

/**
 * Os estados que a barra da linha mostra: a fazer, em andamento, concluída e atrasada; "em deslocamento" fica com o
 * índigo que o painel do gestor já usa para o técnico a caminho (lib/os/estado-atividade), e a cancelada, apagada.
 */
export type TomLinha = "a-fazer" | "deslocamento" | "andamento" | "concluida" | "atrasada" | "cancelada";

/**
 * O estado da linha: o rótulo (texto simples) e o tom da barra. "Atrasada" é a regra única do sistema (o prazo
 * DEFINIDO pelo escritório já passou: lib/os/prazo-execucao), nunca um palpite pelo horário.
 */
export function estadoDaLinha(p: {
  estado: EstadoCartao; status: string; pausada: boolean; prazo?: string | null; agora: number;
}): { tom: TomLinha; rotulo: string } {
  const rotulo =
    p.estado === "concluida" ? "Concluída"
      : p.estado === "cancelada" ? "Cancelada"
        : p.estado === "a-caminho" ? "Em deslocamento"
          : p.estado === "chegou" ? "No local"
            : p.estado === "em-andamento" ? (p.pausada ? "Pausada" : "Em andamento")
              : "A fazer";
  if (p.estado === "concluida") return { tom: "concluida", rotulo };
  if (p.estado === "cancelada") return { tom: "cancelada", rotulo };
  if (prazoParaOTecnico({ statusAtividade: p.status, prazo: p.prazo }, new Date(p.agora))?.situacao === "ATRASADO") return { tom: "atrasada", rotulo };
  return { tom: p.estado === "antes" ? "a-fazer" : p.estado === "a-caminho" ? "deslocamento" : "andamento", rotulo };
}

/**
 * T1 (4) — quanto uma OS já andou, de 0 a 1, para a barra do dia. Antes a barra contava só as CONCLUÍDAS: com 2 OS
 * em andamento ela ficava vazia o dia inteiro. Decisão: a OS é uma sequência de passos — chegar (ou começar), cada
 * equipamento resolvido (atendido e completo, ou marcado como não atendido) e concluir. Assim a OS em andamento
 * conta parcial pelo progresso dos equipamentos, nunca chega a 100% antes do "Concluir" (o contador diz "concluída"
 * só então) e a OS sem equipamento em andamento vale meia. Antes de chegar (a fazer, a caminho), nada; cancelada
 * sai da conta (null).
 */
export function progressoDaOs(p: { estado: EstadoCartao; equipamentos: number; resolvidos: number }): number | null {
  if (p.estado === "cancelada") return null;
  if (p.estado === "concluida") return 1;
  if (p.estado === "antes" || p.estado === "a-caminho") return 0;
  const n = Math.max(0, p.equipamentos);
  return (1 + Math.min(Math.max(0, p.resolvidos), n)) / (n + 2);
}

/**
 * A barra do dia: a média do andamento das OS (a cancelada fica de fora). `mostrar` = há o que contar — sem nada
 * começado, a barra vazia não aparece (pedido do Edione, 05/12).
 */
export function progressoDoDia(oss: readonly Parameters<typeof progressoDaOs>[0][]): { fracao: number; mostrar: boolean } {
  const partes = oss.map(progressoDaOs).filter((v): v is number => v !== null);
  if (!partes.length) return { fracao: 0, mostrar: false };
  const fracao = partes.reduce((s, v) => s + v, 0) / partes.length;
  return { fracao, mostrar: fracao > 0 };
}

/** O endereço numa linha sem travessão: "Av. Paulista, 1000 — São Paulo/SP" → "Av. Paulista, 1000, São Paulo/SP". */
export const semTravessao = (t: string) => t.replace(/\s*[—–]\s*/g, ", ");

/** A contagem de equipamentos em texto curto: "1 equip.", "3 equip." (sem equipamento, nada). */
export const textoEquipamentos = (n: number) => (n > 0 ? `${n} equip.` : null);
