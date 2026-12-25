/** Dias úteis e feriados nacionais (puro): os prazos das licitações e o vencimento dos contratos usam a mesma conta. */
const dois = (n: number) => String(n).padStart(2, "0");
const chaveUTC = (d: Date) => `${d.getUTCFullYear()}-${dois(d.getUTCMonth() + 1)}-${dois(d.getUTCDate())}`;

/** O domingo de Páscoa (algoritmo de Meeus/Jones/Butcher, calendário gregoriano) */
function pascoa(ano: number): Date {
  const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(ano, mes - 1, dia));
}

/** Os feriados nacionais de data fixa ("MM-DD") e o nome de cada um. O de 20/11 é nacional desde 2024 */
const FIXOS: Record<string, string> = {
  "01-01": "Confraternização Universal", "04-21": "Tiradentes", "05-01": "Dia do Trabalho", "09-07": "Independência", "10-12": "Nossa Senhora Aparecida",
  "11-02": "Finados", "11-15": "Proclamação da República", "11-20": "Consciência Negra", "12-25": "Natal",
};

/** O nome do feriado NACIONAL do dia ("AAAA-MM-DD"), ou null. Feriado estadual e municipal não entram: não há cadastro */
export function nomeDoFeriado(chave: string): string | null {
  if (!feriadosNacionais(Number(chave.slice(0, 4))).has(chave)) return null;
  return FIXOS[chave.slice(5)] ?? "Sexta-feira Santa";
}

const cacheFeriados = new Map<number, Set<string>>();
/** Os feriados NACIONAIS do ano ("AAAA-MM-DD"): os de data fixa (Lei 662/1949, 6.802/1980, 14.759/2023) e a Sexta-feira Santa */
export function feriadosNacionais(ano: number): Set<string> {
  let s = cacheFeriados.get(ano);
  if (!s) {
    const fixos = Object.keys(FIXOS).filter((d) => d !== "11-20" || ano >= 2024);
    const sexta = pascoa(ano); sexta.setUTCDate(sexta.getUTCDate() - 2);
    s = new Set([...fixos.map((d) => `${ano}-${d}`), chaveUTC(sexta)]);
    cacheFeriados.set(ano, s);
  }
  return s;
}

/** O dia ("AAAA-MM-DD") é útil: de segunda a sexta e não é feriado nacional */
export function ehDiaUtil(chave: string): boolean {
  const d = new Date(`${chave}T00:00:00Z`);
  const semana = d.getUTCDay();
  return semana !== 0 && semana !== 6 && !feriadosNacionais(d.getUTCFullYear()).has(chave);
}

/** Os feriados que a empresa cadastrou: os de uma data só ("2027-02-09") e os de todo ano ("06-13") */
export interface FeriadosDaEmpresa { datas: ReadonlySet<string>; todoAno: ReadonlySet<string> }
/** O dia ("AAAA-MM-DD") é feriado para a empresa: nacional ou cadastrado por ela */
export const ehFeriado = (dia: string, f: FeriadosDaEmpresa) =>
  feriadosNacionais(Number(dia.slice(0, 4))).has(dia) || f.datas.has(dia) || f.todoAno.has(dia.slice(5));
export const SEM_FERIADOS_DA_EMPRESA: FeriadosDaEmpresa = { datas: new Set(), todoAno: new Set() };

const outroDia = (dia: string, n: number) => { const [a, m, d] = dia.split("-").map(Number); return chaveUTC(new Date(Date.UTC(a, m - 1, d + n))); };
/** O dia ("AAAA-MM-DD") cai em sábado, domingo ou feriado da empresa (os nacionais e os cadastrados por ela) */
export function ehDiaNaoUtil(dia: string, feriados: FeriadosDaEmpresa): boolean {
  const semana = new Date(`${dia}T00:00:00Z`).getUTCDay();
  return semana === 0 || semana === 6 || ehFeriado(dia, feriados);
}
/**
 * O dia que cai em fim de semana ou feriado, pela opção escolhida: manter, adiantar para o dia útil anterior ou postergar
 * para o próximo. Fica dentro de `limites`: o postergado que passaria do fim é adiantado, e o adiantado que cairia antes
 * do começo é postergado. Sem dia útil dentro dos limites, fica na data original.
 */
export function ajustarDiaNaoUtil(dia: string, opcao: string | null | undefined, feriados: FeriadosDaEmpresa, limites: { de: string; ate: string }): string {
  if ((opcao !== "ADIANTAR" && opcao !== "POSTERGAR") || !ehDiaNaoUtil(dia, feriados)) return dia;
  const andar = (passo: 1 | -1) => { for (let i = 1; i <= 60; i++) { const d = outroDia(dia, i * passo); if (!ehDiaNaoUtil(d, feriados)) return d; } return dia; };
  const cabe = (d: string) => d >= limites.de && d <= limites.ate;
  const preferido = andar(opcao === "ADIANTAR" ? -1 : 1);
  if (cabe(preferido) || !cabe(dia)) return preferido;
  const outro = andar(opcao === "ADIANTAR" ? 1 : -1);
  return cabe(outro) ? outro : dia;
}
