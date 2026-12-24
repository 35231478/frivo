/**
 * Duas pessoas no mesmo cadastro (cliente, fornecedor, colaborador, veículo). Esses formulários mandam o cadastro
 * inteiro: quem salvava por último devolvia tudo ao que tinha aberto, sem aviso. A tela manda também o que ABRIU
 * (`antes`, montado como o que ela grava) e aqui cada campo é conferido:
 *  - o que esta pessoa não mexeu fica como está gravado agora (`fica`: a rota troca o enviado pelo gravado);
 *  - o que as duas mudaram para valores diferentes é recusado, com o valor de agora (`conflitos`).
 * Mesma ideia de lib/ao-mesmo-tempo/edicao. Sem `antes` (integração, tela aberta antes da atualização), grava como sempre.
 */
import type { Conflito } from "@/lib/ao-mesmo-tempo/edicao";

export interface CampoDoCadastro {
  rotulo: string;
  /** `conjunto`: a ordem não conta; `lista`: a ordem conta; `sim`: vazio é o mesmo que não; `objeto`: um valor com partes */
  tipo?: "numero" | "dia" | "conjunto" | "lista" | "sim" | "objeto";
  /** Como a pessoa lê o valor de agora (sem isto, o próprio valor) */
  texto?: (v: unknown) => string | null;
}

const TEXTO_MAXIMO = 80;
const chavesEmOrdem = (_: string, v: unknown) =>
  v && typeof v === "object" && !Array.isArray(v) && !(v instanceof Date) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v;

/** Sem as partes vazias e com os números como texto: "10" da tela e 10 do banco são o mesmo valor */
function partes(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(partes);
  if (v instanceof Date) return v.toISOString();
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, partes(x)] as const).filter(([, x]) => x !== null).sort(([a], [b]) => (a < b ? -1 : 1)));
  return v === undefined || v === null || v === "" ? null : typeof v === "boolean" ? v : String(v).trim();
}

function igualar(v: unknown, tipo: CampoDoCadastro["tipo"]): string {
  if (tipo === "sim") return v ? "Sim" : "Não";
  if (v === null || v === undefined || v === "") return "";
  if (tipo === "numero") return String(Number(v));
  if (tipo === "dia") return (v instanceof Date ? v.toISOString() : String(v)).slice(0, 10);
  if (tipo === "conjunto") return Array.isArray(v) ? [...v].map((x) => (x && typeof x === "object" ? JSON.stringify(x, chavesEmOrdem) : String(x))).sort().join("|") : "";
  if (tipo === "objeto") return JSON.stringify(partes(v));
  if (tipo === "lista") return Array.isArray(v) && v.length ? JSON.stringify(v, chavesEmOrdem) : "";
  return String(v).trim();
}

function textoDe(c: CampoDoCadastro, valor: unknown): string {
  const t = c.texto ? c.texto(valor) : c.tipo === "dia" ? igualar(valor, "dia").split("-").reverse().join("/") : c.tipo === "conjunto" && Array.isArray(valor) ? valor.join(", ") : igualar(valor, c.tipo);
  return !t ? "vazio" : t.length > TEXTO_MAXIMO ? `${t.slice(0, TEXTO_MAXIMO)}…` : t;
}

export interface EdicaoDoCadastro {
  antes: unknown;
  /** O mesmo `antes` já lido pelo schema da rota: maiúsculas e espaços arrumados não são mudança da pessoa */
  antesLido?: Record<string, unknown> | null;
  enviado: Record<string, unknown>;
  gravado: Record<string, unknown>;
  campos: Record<string, CampoDoCadastro>;
  /** Campos que só valem juntos (o endereço): se as duas pessoas mexeram em algum deles, pergunta em vez de misturar */
  juntos?: readonly (readonly string[])[];
}

export function conferirCadastro({ antes, antesLido, enviado, gravado, campos, juntos = [] }: EdicaoDoCadastro): { fica: string[]; conflitos: Conflito[] } {
  if (!antes || typeof antes !== "object" || Array.isArray(antes)) return { fica: [], conflitos: [] };
  const aberto = antes as Record<string, unknown>;
  const fica: string[] = [], conflitos: Conflito[] = [], mexidos = new Set<string>(), iguais = new Set<string>();
  const conflito = (campo: string) => conflitos.push({ campo, rotulo: campos[campo].rotulo, agora: textoDe(campos[campo], gravado[campo]) });
  for (const [campo, c] of Object.entries(campos)) {
    if (enviado[campo] === undefined || !(campo in aberto) || !(campo in gravado)) continue;
    const eras = [aberto[campo], ...(antesLido && campo in antesLido ? [antesLido[campo]] : [])].map((v) => igualar(v, c.tipo));
    const novo = igualar(enviado[campo], c.tipo), agora = igualar(gravado[campo], c.tipo);
    const mudouAqui = !eras.includes(novo), mudouLa = !eras.includes(agora);
    if (mudouAqui) mexidos.add(campo);
    if (novo === agora) { iguais.add(campo); continue; }
    if (mudouAqui && mudouLa) conflito(campo);
    else if (mudouLa) fica.push(campo);
  }
  // O endereço de uma pessoa com o número da outra não é o endereço de ninguém
  for (const grupo of juntos) {
    if (!grupo.some((g) => mexidos.has(g) && !iguais.has(g))) continue;
    for (const campo of grupo) {
      const i = fica.indexOf(campo);
      if (i >= 0) { fica.splice(i, 1); conflito(campo); }
    }
  }
  return { fica, conflitos };
}

/** O enviado com o que fica como está gravado */
export function comOQueFica<T extends object>(enviado: T, gravado: Record<string, unknown>, fica: readonly string[]): T {
  return { ...enviado, ...Object.fromEntries(fica.map((c) => [c, gravado[c]])) };
}
