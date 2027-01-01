/**
 * Faturar o mês (docs/faturar-o-mes.md) — regras puras, usadas pela tela "A faturar" e pelo servidor.
 * A competência padrão, as chaves de cada origem e os totais do que está marcado.
 */
import { partesBR } from "@/lib/fuso";

/** Até este dia, o "Faturar o mês" abre no mês anterior. PR4: a empresa escolhe (Configurações › Faturar o mês) */
export const DIA_CORTE_PADRAO = 10;
/** PR4: o dia em que a rotina gera sozinha, quando ligada */
export const DIA_GERAR_PADRAO = 5;
/** Os dias vão de 1 a 28 (todo mês tem) */
export const limitarDia = (n: unknown, padrao: number) => {
  const v = Math.trunc(Number(n));
  return Number.isFinite(v) && v >= 1 && v <= 28 ? v : padrao;
};

export interface Competencia { ano: number; mes: number }

/** Até o dia de corte, o mês anterior (o mês que acabou ainda está sendo faturado); depois, o mês atual */
export function competenciaPadrao(agora: Date = new Date(), diaCorte = DIA_CORTE_PADRAO): Competencia {
  const { ano, mes, dia } = partesBR(agora);
  if (dia > diaCorte) return { ano, mes: mes + 1 };
  return mes === 0 ? { ano: ano - 1, mes: 12 } : { ano, mes };
}

/** "2026-11" → { ano: 2026, mes: 11 }; inválida → null */
export function lerCompetencia(texto: string | null | undefined): Competencia | null {
  const m = /^(\d{4})-(\d{2})$/.exec(texto ?? "");
  if (!m) return null;
  const ano = Number(m[1]);
  const mes = Number(m[2]);
  if (mes < 1 || mes > 12 || ano < 2000 || ano > 2100) return null;
  return { ano, mes };
}

export const chaveCompetencia = (c: Competencia) => `${c.ano}-${String(c.mes).padStart(2, "0")}`;

/** PR4: a configuração do "Faturar o mês sozinho" (Configurações) */
export interface ConfigFaturarMes { auto: boolean; dia: number; ultima: string | null }

/**
 * PR4: hoje a rotina gera sozinha? Ligado, no dia escolhido (horário de Brasília), fatura o mês que acabou; uma vez
 * por competência (a última fica gravada). Devolve a competência a gerar, ou null.
 * FX-22: a rotina que não rodou no dia escolhido gera no próximo dia do mesmo mês em que rodar, se a última gerada foi a
 * competência imediatamente anterior. Sem esse registro (nunca gerou, ou ficou desligado), só no dia exato.
 */
export function competenciaDoAutomatico(cfg: ConfigFaturarMes, agora: Date = new Date()): Competencia | null {
  if (!cfg.auto) return null;
  const { ano, mes, dia } = partesBR(agora);
  const escolhido = limitarDia(cfg.dia, DIA_GERAR_PADRAO);
  if (dia < escolhido) return null;
  const comp = mes === 0 ? { ano: ano - 1, mes: 12 } : { ano, mes };
  if (cfg.ultima === chaveCompetencia(comp)) return null;
  return dia === escolhido || cfg.ultima === chaveCompetencia(competenciaVizinha(comp, -1)) ? comp : null;
}

/**
 * FX-22: o que fica gravado como última competência ao ligar ou trocar o dia. Dia que já passou: este mês não gera
 * sozinho (como sempre foi). Dia de hoje em diante: a anterior, para a rotina que falhar no dia ainda gerar depois.
 */
export function ultimaAoLigar(dia: number, ultima: string | null, agora: Date = new Date()): string {
  const { ano, mes, dia: hoje } = partesBR(agora);
  const comp = mes === 0 ? { ano: ano - 1, mes: 12 } : { ano, mes };
  const chave = chaveCompetencia(comp);
  return ultima === chave || hoje > dia ? chave : chaveCompetencia(competenciaVizinha(comp, -1));
}

/** Ligar (ou trocar para) este dia agora só gera no mês que vem? O dia já passou, ou a competência já saiu. O dia 0 sempre passou. */
export const soGeraNoMesQueVem = (dia: number, ultima: string | null, agora: Date = new Date()): boolean =>
  ultimaAoLigar(dia, ultima, agora) === ultimaAoLigar(0, null, agora);

/** FX-22: a rodada que marcou a competência e parou no meio (sem resumo) é retomada depois desta folga */
export const FOLGA_RETOMADA_MS = 60 * 60 * 1000;
export function rodadaInterrompida(c: { ultima: string | null; em: Date | null; resumo: ResumoAutomatico | null }, agora: Date = new Date()): Competencia | null {
  if (!c.ultima || !c.em || c.resumo?.competencia === c.ultima || agora.getTime() - c.em.getTime() < FOLGA_RETOMADA_MS) return null;
  // Só a competência deste mês, e marcada pela própria rotina neste mês (ligar também grava a última, sem a hora)
  const daVez = ({ ano, mes }: { ano: number; mes: number }) => (mes === 0 ? { ano: ano - 1, mes: 12 } : { ano, mes });
  const comp = daVez(partesBR(agora));
  return chaveCompetencia(comp) === c.ultima && chaveCompetencia(daVez(partesBR(c.em))) === c.ultima ? comp : null;
}

/** PR4: o que a geração automática gravou (o aviso no sino e a tela de configuração) */
export interface ResumoAutomatico { competencia: string; faturas: number; total: number; fora: number; erro?: string }
/** Por quantos dias o sino avisa da geração automática */
export const DIAS_AVISO_AUTOMATICO = 7;
/** O aviso vale nos dias seguintes à geração, quando saiu fatura ou deu erro */
export function avisoDoResumo(em: Date | null, resumo: ResumoAutomatico | null, agora: Date = new Date()): ResumoAutomatico | null {
  if (!em || !resumo || (!resumo.faturas && !resumo.erro)) return null;
  return agora.getTime() - em.getTime() <= DIAS_AVISO_AUTOMATICO * 86_400_000 ? resumo : null;
}

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
/** "novembro de 2026" */
export const rotuloCompetencia = (c: Competencia) => `${MESES[c.mes - 1]} de ${c.ano}`;

/** O mês antes e depois (o seletor de competência) */
export function competenciaVizinha(c: Competencia, passo: 1 | -1): Competencia {
  const i = c.ano * 12 + (c.mes - 1) + passo;
  return { ano: Math.floor(i / 12), mes: (i % 12) + 1 };
}

/**
 * O "Fatura com aprovação do cliente" do cadastro grava o perfil de faturamento que já existe (COM_APROVACAO), sem
 * coluna nova. Desligar só limpa quando era COM_APROVACAO (o outro perfil gravado, como Fatura única, fica). Sem o
 * campo no pedido, nada muda.
 */
export function perfilDaAprovacao(comAprovacao: boolean | undefined, atual: string | null | undefined): { tipoFaturamento?: "COM_APROVACAO" | null } {
  if (comAprovacao === undefined) return {};
  if (comAprovacao) return { tipoFaturamento: "COM_APROVACAO" };
  return atual === "COM_APROVACAO" ? { tipoFaturamento: null } : {};
}

export type TipoOrigem = "contrato" | "os" | "orcamento";

/** Uma linha do "A faturar": uma origem que vira linhas da fatura */
export interface LinhaAFaturar {
  /** "contrato:id", "os:id", "orcamento:id" */
  chave: string;
  tipo: TipoOrigem;
  id: string;
  /** "Contrato CT-12", "OS 123", "Orçamento ORC-2026-0004" */
  titulo: string;
  /** O que é (descrição curta, mês de conclusão, OS gerada) */
  detalhe: string;
  /** Líquido da origem (itens − desconto) */
  valor: number;
  /** Retenção prevista da origem (a dos serviços dela) */
  retencoes: number;
  /** Não pode ser cobrada agora: o motivo (a linha vem desmarcada e travada) */
  bloqueio: string | null;
  /** Onde abrir a origem */
  href: string;
  /** OS do contrato CONSOLIDADO: a chave do contrato em que ela entra */
  dentroDe?: string;
  /** Mês de antes de o contrato entrar no Frivo: pode ser cobrada, mas vem desmarcada e a geração automática não leva */
  conferir?: boolean;
}

/** O motivo que a tela e o resumo mostram na mensalidade de antes da entrada do contrato */
export const CONFERIR_ANTES_DO_FRIVO = "Mês anterior à entrada do contrato no Frivo. Marcar só se o sistema anterior não cobrou.";

/** A competência é de antes do mês em que o contrato foi cadastrado no Frivo (horário de Brasília)? */
export function antesDoFrivo(criadoEm: Date, c: Competencia): boolean {
  const { ano, mes } = partesBR(criadoEm);
  return c.ano * 12 + c.mes < ano * 12 + mes + 1;
}

export interface ClienteAFaturar {
  id: string;
  nome: string;
  /** Perfil "Com aprovação": a fatura vai antes como boletim de medição pelo link público */
  comAprovacao: boolean;
  /** Uma fatura por contrato (as OS e orçamentos avulsos numa fatura à parte) */
  porContrato: boolean;
  linhas: LinhaAFaturar[];
}

export interface AFaturar {
  competencia: Competencia;
  clientes: ClienteAFaturar[];
}

const ROTA_ORIGEM: Record<TipoOrigem, string> = { contrato: "contratos", os: "ordens", orcamento: "orcamentos" };
const TIPOS_ORIGEM: TipoOrigem[] = ["contrato", "os", "orcamento"];
type LinhaCompacta = [tipo: number, id: string, titulo: string, detalhe: string, valor: number, retencoes?: number, bloqueio?: string | null, dentroDe?: string, chave?: string, href?: string, conferir?: 1];

/**
 * O "A faturar" para viajar até o aparelho: a mesma informação, sem os nomes dos campos em cada linha e sem a chave e o
 * endereço, que saem do tipo e do id (fora do padrão, vão por extenso). Com mil clientes, a página cai para menos da metade.
 */
export function compactarAFaturar(d: AFaturar): string {
  const linha = (l: LinhaAFaturar): LinhaCompacta => {
    const x: LinhaCompacta = [TIPOS_ORIGEM.indexOf(l.tipo), l.id, l.titulo, l.detalhe, l.valor];
    const chave = l.chave === `${l.tipo}:${l.id}` ? undefined : l.chave, href = l.href === `/${ROTA_ORIGEM[l.tipo]}/${l.id}` ? undefined : l.href;
    const fim = chave || href || l.conferir;
    if (l.retencoes || l.bloqueio != null || l.dentroDe || fim) x.push(l.retencoes);
    if (l.bloqueio != null || l.dentroDe || fim) x.push(l.bloqueio);
    if (l.dentroDe || fim) x.push(l.dentroDe ?? "");
    if (fim) x.push(chave ?? "", href ?? "");
    if (l.conferir) x.push(1);
    return x;
  };
  return JSON.stringify([d.competencia.ano, d.competencia.mes, d.clientes.map((c) => [c.id, c.nome, (c.comAprovacao ? 1 : 0) + (c.porContrato ? 2 : 0), c.linhas.map(linha)])]);
}

/** O caminho de volta: exatamente o que `aFaturarDoMes` devolveu */
export function abrirAFaturar(texto: string): AFaturar {
  const [ano, mes, clientes] = JSON.parse(texto) as [number, number, [string, string, number, LinhaCompacta[]][]];
  return {
    competencia: { ano, mes },
    clientes: clientes.map(([id, nome, marcas, linhas]) => ({
      id, nome, comAprovacao: !!(marcas & 1), porContrato: !!(marcas & 2),
      linhas: linhas.map(([t, idLinha, titulo, detalhe, valor, retencoes = 0, bloqueio = null, dentroDe, chave, href, conferir]) => {
        const tipo = TIPOS_ORIGEM[t];
        return { chave: chave || `${tipo}:${idLinha}`, tipo, id: idLinha, titulo, detalhe, valor, retencoes, bloqueio, href: href || `/${ROTA_ORIGEM[tipo]}/${idLinha}`, ...(dentroDe ? { dentroDe } : {}), ...(conferir ? { conferir: true } : {}) };
      }),
    })),
  };
}

/** O que entra na fatura de cada cliente (o "Gerar faturas") */
export interface SelecaoCliente { clienteId: string; chaves: string[] }

const r2 = (v: number) => Math.round(v * 100) / 100;

/** A linha pode ir para a fatura? (sem bloqueio e, a OS de contrato, com o contrato marcado) */
export function podeMarcar(linha: LinhaAFaturar, marcadas: ReadonlySet<string>): boolean {
  if (linha.bloqueio) return false;
  return !linha.dentroDe || marcadas.has(linha.dentroDe);
}

const livres = (dados: AFaturar, entra: (l: LinhaAFaturar) => boolean = () => true) =>
  new Set(dados.clientes.flatMap((c) => c.linhas.filter((l) => !l.bloqueio && entra(l)).map((l) => l.chave)));

/** Tudo o que pode ser cobrado vem marcado, menos a mensalidade de antes da entrada do contrato no Frivo */
export const marcacaoInicial = (dados: AFaturar): Set<string> => livres(dados, (l) => !l.conferir);

/** O "Selecionar todos": também a mensalidade a conferir (a confirmação avisa) */
export const marcacaoCompleta = (dados: AFaturar): Set<string> => livres(dados);

/** Quantas mensalidades de antes da entrada do contrato estão marcadas */
export const aConferirMarcadas = (dados: AFaturar, marcadas: ReadonlySet<string>): number =>
  dados.clientes.reduce((n, c) => n + c.linhas.filter((l) => l.conferir && marcadas.has(l.chave)).length, 0);

/** As chaves que valem (a OS do contrato desmarcado não vale sozinha) */
export function chavesValidas(cliente: ClienteAFaturar, marcadas: ReadonlySet<string>): string[] {
  return cliente.linhas.filter((l) => marcadas.has(l.chave) && podeMarcar(l, marcadas)).map((l) => l.chave);
}

export interface Totais { clientes: number; itens: number; bruto: number; retencoes: number; liquido: number }

export function totaisDoCliente(cliente: ClienteAFaturar, marcadas: ReadonlySet<string>): Totais {
  const validas = new Set(chavesValidas(cliente, marcadas));
  const linhas = cliente.linhas.filter((l) => validas.has(l.chave));
  const bruto = r2(linhas.reduce((s, l) => s + l.valor, 0));
  const retencoes = r2(linhas.reduce((s, l) => s + l.retencoes, 0));
  return { clientes: linhas.length ? 1 : 0, itens: linhas.length, bruto, retencoes, liquido: r2(bruto - retencoes) };
}

export function totaisGerais(dados: AFaturar, marcadas: ReadonlySet<string>): Totais {
  const t: Totais = { clientes: 0, itens: 0, bruto: 0, retencoes: 0, liquido: 0 };
  for (const c of dados.clientes) {
    const x = totaisDoCliente(c, marcadas);
    t.clientes += x.clientes; t.itens += x.itens; t.bruto += x.bruto; t.retencoes += x.retencoes;
  }
  return { ...t, bruto: r2(t.bruto), retencoes: r2(t.retencoes), liquido: r2(t.bruto - t.retencoes) };
}

/**
 * A tela em páginas (padrão das listas: 50 clientes por página). A marcação é uma só para todas as páginas: o que está
 * numa página que não aparece continua marcado (ou não) e entra no "Gerar faturas" do mesmo jeito.
 */
export const POR_PAGINA_FATURAR = 50;

export function clientesDaPagina(dados: AFaturar, pagina: number, porPagina: number): ClienteAFaturar[] {
  const ultima = Math.max(1, Math.ceil(dados.clientes.length / porPagina));
  const p = Math.min(Math.max(1, Math.floor(pagina) || 1), ultima);
  return dados.clientes.slice((p - 1) * porPagina, p * porPagina);
}

/** O que há para faturar na competência, em todas as páginas: clientes, itens que podem ser cobrados e o total deles */
export function totaisDeTudo(dados: AFaturar): Totais {
  return totaisGerais(dados, marcacaoCompleta(dados));
}

/**
 * A caixa do topo, como nas listas: `pagina` = tudo o que pode ser marcado nos clientes desta página está marcado;
 * `alguma` = algo desta página está; `tudo` = tudo o que pode ser marcado, em todas as páginas, está.
 */
export function selecaoDaPagina(dados: AFaturar, daPagina: readonly ClienteAFaturar[], marcadas: ReadonlySet<string>) {
  const livres = daPagina.flatMap((c) => c.linhas.filter((l) => !l.bloqueio).map((l) => l.chave));
  const todas = [...marcacaoCompleta(dados)];
  return {
    pagina: livres.length > 0 && livres.every((k) => marcadas.has(k)),
    alguma: daPagina.some((c) => chavesValidas(c, marcadas).length > 0),
    tudo: todas.length > 0 && todas.every((k) => marcadas.has(k)),
    livresDaPagina: livres,
  };
}

/** O resumo do "Gerar faturas" */
export interface FaturaGerada {
  id: string; numero: string; cliente: string; valor: number;
  /** "aprovacao": enviada como boletim de medição; "aprovada": nasceu aprovada (nota a seguir) */
  caminho: "aprovacao" | "aprovada";
  /** NFS-e: enviada à prefeitura, autorizada, ou não saiu (o motivo fica em pendencias) */
  nota: "enviada" | "autorizada" | "nao" | null;
  boleto: boolean;
  pendencias: string[];
}
export interface ItemFora { cliente: string; item: string; motivo: string }
export interface ResumoFaturamento { faturas: FaturaGerada[]; fora: ItemFora[]; total: number }
