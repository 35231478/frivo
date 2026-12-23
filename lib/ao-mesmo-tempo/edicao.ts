/**
 * Duas pessoas editando o mesmo registro: a tela manda, junto do que grava, o que ela ABRIU em cada campo (`antes`).
 *  - o campo que esta pessoa não mexeu não é regravado: a mudança que outra fez enquanto isso continua;
 *  - o campo que as duas mudaram é recusado com quem mudou, a hora e o valor de agora (409, `mudou: true`), e a tela
 *    pergunta antes de gravar por cima (`gravarPorCima`).
 * Quem trabalha sozinho não vê nada, e o que muda por outro caminho (boleto conferido, situação da OS) não atrapalha.
 * Sem `antes` (integração, tela aberta antes da atualização), grava como sempre. docs/varredura/ao-mesmo-tempo.md
 */
import { quemEQuando } from "@/lib/ao-mesmo-tempo/repetida";

/** O que o registro tem agora em um campo. `texto` = como a pessoa lê (o nome, a data, o valor em reais) */
export interface CampoAtual { rotulo: string; valor: unknown; texto?: string | null; tipo?: "numero" | "dia" | "instante" | "rateio" }
export interface Conflito { campo: string; rotulo: string; agora: string }

const TEXTO_MAXIMO = 80;
const brDoDia = (s: string) => (/^\d{4}-\d{2}-\d{2}$/.test(s) ? s.split("-").reverse().join("/") : s);

type LinhaLida = { categoriaId?: string | null; valor: unknown; centros?: { centroCustoId?: string | null; valor: unknown }[] };
function igualar(v: unknown, tipo?: CampoAtual["tipo"]): string {
  if (v === null || v === undefined || v === "") return "";
  if (tipo === "numero") return String(Number(v));
  if (tipo === "dia") return (v instanceof Date ? v.toISOString() : String(v)).slice(0, 10);
  if (tipo === "instante") return String(Math.floor(new Date(v as string | Date).getTime() / 60_000));
  if (tipo === "rateio") return JSON.stringify((v as LinhaLida[]).map((l) => [l.categoriaId, Number(l.valor), (l.centros ?? []).map((c) => [c.centroCustoId, Number(c.valor)]).sort()]).sort());
  return String(v).trim();
}

/** Compara o que a tela abriu, o que ela manda e o que está gravado */
export function compararEdicao(antes: unknown, enviado: Record<string, unknown>, atual: Record<string, CampoAtual>): { intocados: string[]; conflitos: Conflito[] } {
  const intocados: string[] = [], conflitos: Conflito[] = [];
  if (!antes || typeof antes !== "object" || Array.isArray(antes)) return { intocados, conflitos };
  const aberto = antes as Record<string, unknown>;
  for (const [campo, a] of Object.entries(atual)) {
    if (enviado[campo] === undefined || !(campo in aberto)) continue;
    const [era, novo, agora] = [aberto[campo], enviado[campo], a.valor].map((v) => igualar(v, a.tipo));
    if (novo === era) { if (agora !== era) intocados.push(campo); continue; }
    if (agora === era || agora === novo) continue;
    const texto = a.texto === undefined ? (a.tipo === "dia" ? brDoDia(agora) : agora) : a.texto ?? "";
    conflitos.push({ campo, rotulo: a.rotulo, agora: texto.length > TEXTO_MAXIMO ? `${texto.slice(0, TEXTO_MAXIMO)}…` : texto || "vazio" });
  }
  return { intocados, conflitos };
}

export interface QuemMudou { nome: string | null; em: Date }

/** "Alterado por Ana Souza às 14:32. Valor: R$ 150,00." */
export function fraseDaMudanca(quem: QuemMudou | null, oque: string[] = [], agora?: Date): string {
  const inicio = quem ? `Alterado ${quemEQuando(quem.nome ?? "outra pessoa", quem.em, agora)}.` : "Alterado por outra pessoa.";
  return oque.length ? `${inicio} ${oque.join("; ")}.` : inicio;
}

export interface CorpoMudou { erro: string; mudou: true; mudancas?: Conflito[] }
export const corpoMudou = (quem: QuemMudou | null, conflitos: Conflito[] = [], oque?: string[]): CorpoMudou => ({
  erro: fraseDaMudanca(quem, oque ?? conflitos.map((c) => `${c.rotulo}: ${c.agora}`)), mudou: true, ...(conflitos.length > 0 && { mudancas: conflitos }),
});

/** Outra gravação entrou entre a leitura e a escrita (o registro já travado mostra outra data) */
export class ErroMudouAgora extends Error {}
