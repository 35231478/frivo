/**
 * A GERAL BEM IGUAL AO FIELD (docs/os-field/igual-ao-field.md, parte 1) — regras puras, sem React.
 *
 *  - o cartão da atividade: "Duração estimada", "Duração real" (sem as pausas), "Data/hora do agendamento" e
 *    "Observação" (a primeira linha; sem ela, "Não atribuído", como no Field);
 *  - o filtro "Filtrar por" das atividades;
 *  - "Atividades (n/20)";
 *  - o Tipo de OS de Dados da OS (até a OS ter o tipo dela, na parte 7: o das atividades, com os minutos somados);
 *  - o endereço do cliente e o da OS, por extenso, e o link do mapa;
 *  - o Resumo da OS (até a IA, na parte 7: a descrição e as conclusões das atividades).
 */

export interface PausaCartao { inicio: string | Date; fim: string | Date | null }

export interface AtividadeCartao {
  status: string;
  iniciadaEm?: string | Date | null;
  concluidaEm?: string | Date | null;
  pausas?: PausaCartao[] | null;
}

const ms = (d: string | Date) => new Date(d).getTime();

/**
 * Quanto a atividade durou de verdade, sem as pausas: "7h 4m 31s", como no Field. Em andamento conta até `agora`; com o término informado (o que já foi feito), até ele.
 * Sem início (ainda não começou), null.
 */
export function duracaoRealMs(a: AtividadeCartao, agora: Date): number | null {
  if (!a.iniciadaEm) return null;
  const fim = a.concluidaEm ? ms(a.concluidaEm) : agora.getTime();
  let total = Math.max(0, fim - ms(a.iniciadaEm));
  for (const p of a.pausas ?? []) {
    const ini = Math.max(ms(p.inicio), ms(a.iniciadaEm));
    const f = Math.min(p.fim ? ms(p.fim) : fim, fim);
    if (f > ini) total -= f - ini;
  }
  return Math.max(0, total);
}

/** 25.471.000 ms → "7h 4m 31s"; sem horas, "4m 31s"; sem minutos, "31s" */
export function textoDuracao(msTotal: number): string {
  const s = Math.floor(msTotal / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const seg = s % 60;
  if (h > 0) return `${h}h ${m}m ${seg}s`;
  if (m > 0) return `${m}m ${seg}s`;
  return `${seg}s`;
}

/** "Duração estimada: 180 minutos" (o Field escreve os minutos) */
export function textoDuracaoEstimada(min: number | null | undefined): string | null {
  return min && min > 0 ? `${min} minutos` : null;
}

/** A observação no cartão: a primeira linha (o Field corta no fim do cartão); sem ela, "Não atribuído", como no Field */
export function observacaoDoCartao(obs: string | null | undefined): { texto: string; vazia: boolean } {
  const linha = (obs ?? "").split(/\r?\n/).map((l) => l.trim()).find(Boolean);
  return linha ? { texto: linha, vazia: false } : { texto: "Não atribuído", vazia: true };
}

/** "Filtrar por": as situações do Field (a cancelada no fim) */
export const FILTROS_SITUACAO = [
  { valor: "", rotulo: "Todas as situações" },
  { valor: "AGENDADA", rotulo: "Agendadas" },
  { valor: "EM_ANDAMENTO", rotulo: "Em andamento" },
  { valor: "CONCLUIDA", rotulo: "Concluídas" },
  { valor: "CANCELADA", rotulo: "Canceladas" },
  { valor: "ARQUIVADAS", rotulo: "Arquivadas" },
] as const;
export type FiltroSituacao = (typeof FILTROS_SITUACAO)[number]["valor"];

/** As arquivadas (parte 2) só aparecem no filtro "Arquivadas"; nos outros, ficam de fora */
export function filtrarPorSituacao<T extends { status: string; arquivadaEm?: string | Date | null }>(lista: readonly T[], filtro: string): T[] {
  if (filtro === "ARQUIVADAS") return lista.filter((a) => a.arquivadaEm);
  const naLista = lista.filter((a) => !a.arquivadaEm);
  return filtro ? naLista.filter((a) => a.status === filtro) : naLista;
}

/** "Atividades (1/20)": quantas há e o limite (o contador do Field) */
export function tituloAtividades(qtd: number, max: number): string {
  return `Atividades (${qtd}/${max})`;
}

/**
 * O Tipo de OS de Dados da OS. A OS ainda não tem tipo próprio (parte 7): vale o das atividades que não foram
 * canceladas. Um tipo: o nome e os minutos somados; vários: os nomes juntos; nenhum: null.
 */
export function tipoDaOs(atividades: readonly { status: string; duracaoMin?: number | null; tipoOs?: { id: string; nome: string } | null }[]):
  { nome: string; minutos: number | null } | null {
  const vivas = atividades.filter((a) => a.status !== "CANCELADA" && a.tipoOs);
  if (!vivas.length) return null;
  const nomes = [...new Map(vivas.map((a) => [a.tipoOs!.id, a.tipoOs!.nome])).values()];
  const minutos = vivas.reduce((s, a) => s + (a.duracaoMin && a.duracaoMin > 0 ? a.duracaoMin : 0), 0);
  return { nome: nomes.join(", "), minutos: minutos > 0 ? minutos : null };
}

export interface EnderecoPartes {
  logradouro?: string | null; endereco?: string | null; numero?: string | null; complemento?: string | null;
  bairro?: string | null; cidade?: string | null; estado?: string | null; cep?: string | null;
}

/** "Rua 4, 515 - Setor Central, Goiânia - GO, 74020-045", como o Field escreve; sem nada, null */
export function enderecoPorExtenso(e: EnderecoPartes | null | undefined): string | null {
  if (!e) return null;
  const rua = [e.logradouro ?? e.endereco, e.numero].filter(Boolean).join(", ");
  const ruaComp = [rua, e.complemento].filter(Boolean).join(" ");
  const cidade = [e.cidade, e.estado].filter(Boolean).join(" - ");
  const partes = [[ruaComp, e.bairro].filter(Boolean).join(" - "), cidade, e.cep].filter(Boolean);
  return partes.length ? partes.join(", ") : null;
}

/** O botão do mapa: pelas coordenadas, quando há; senão, pelo endereço */
export function linkDoMapa(e: { latitude?: number | null; longitude?: number | null } & EnderecoPartes): string | null {
  if (typeof e.latitude === "number" && typeof e.longitude === "number") {
    return `https://www.google.com/maps/search/?api=1&query=${e.latitude},${e.longitude}`;
  }
  const texto = enderecoPorExtenso(e);
  return texto ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(texto)}` : null;
}

/**
 * O texto do Resumo da OS até a IA (parte 7): a descrição e a conclusão de cada atividade concluída, na ordem.
 * Sem nada escrito, null (o cartão não aparece).
 */
export function resumoProvisorio(os: { descricao?: string | null; atividades?: { status: string; relatorioConclusao?: string | null }[] | null }): string | null {
  const partes = [
    (os.descricao ?? "").trim(),
    ...(os.atividades ?? []).filter((a) => a.status === "CONCLUIDA").map((a) => (a.relatorioConclusao ?? "").trim()),
  ].filter(Boolean);
  return partes.length ? partes.join("\n\n") : null;
}

/** As iniciais do avatar (sem foto): "Gedean Pereira Nunes" → "GN" */
export function iniciais(nome: string | null | undefined): string {
  const p = (nome ?? "").trim().split(/\s+/).filter(Boolean);
  if (!p.length) return "?";
  return (p.length === 1 ? p[0].slice(0, 2) : p[0][0] + p[p.length - 1][0]).toUpperCase();
}

/** "03/12/2026 08:30", como no cartão do Field (sem o "às"); a atividade só com o dia mostra só o dia */
export function agendamentoDoCartao(texto: string | null): string | null {
  return texto ? texto.replace(" às ", " ") : null;
}

