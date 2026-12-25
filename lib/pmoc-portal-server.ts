/**
 * PMOC PR C (C1) — o que o CLIENTE vê do PMOC no portal: os planos PUBLICADOS (e ativos) dos locais dele, com a
 * vigência, o responsável técnico, a ART, o documento e, com "Ver OS", as OS do plano (feitas e próximas). Mais o laudo
 * da qualidade do ar do local (C3). Sempre filtrado pela empresa E pelo cliente da sessão; rascunho, plano inativo e
 * local inativo não aparecem. Nada de valor: o PMOC não tem preço, e a OS aparece só com número e data.
 */
import { arquivoNoPlano } from "@/lib/arts/art";
import { SELECT_ARQUIVO_DA_ART } from "@/lib/arts/art-server";
import { chaveDiaBR, chaveDiaCivil } from "@/lib/fuso";
import { prisma } from "@/lib/prisma";
import { dataISO, hojeISO, situacaoPmoc } from "@/lib/pmoc";
import { mesesDoRelatorio } from "@/lib/pmoc-relatorio-mensal";
import { diasAvisoLaudo, laudosParaTela, SELECT_LAUDO, type LaudoTela } from "@/lib/pmoc-laudos-server";

/** Quantas OS feitas e quantas datas próximas o cartão do plano mostra */
export const OS_FEITAS_PORTAL = 12;
export const PROXIMAS_PORTAL = 6;

/** D4: PAUSADO = contrato suspenso; CONTRATO_ENCERRADO = contrato cancelado ou encerrado (ENCERRADO é a vigência que acabou) */
export type SituacaoPlanoPortal = "VIGENTE" | "A_INICIAR" | "ENCERRADO" | "PAUSADO" | "CONTRATO_ENCERRADO";
export const LABEL_SITUACAO_PORTAL: Record<SituacaoPlanoPortal, string> = {
  VIGENTE: "Vigente", A_INICIAR: "A iniciar", ENCERRADO: "Vigência encerrada", PAUSADO: "Pausado", CONTRATO_ENCERRADO: "Encerrado",
};

/** A situação do plano no portal, pela vigência e pelo contrato ligado */
export function situacaoNoPortal(s: { status: string; aIniciar: boolean }): SituacaoPlanoPortal {
  if (s.status === "PAUSADO") return "PAUSADO";
  if (s.status === "ENCERRADO") return "CONTRATO_ENCERRADO";
  if (s.status === "EXPIRADO") return "ENCERRADO";
  return s.aIniciar ? "A_INICIAR" : "VIGENTE";
}

/** `local`: o nome do local da visita, só no plano que cobre mais de um local */
export interface OsFeitaPortal { id: string; numero: string; data: string | null; relatorio: string | null; local?: string | null }
/** `aReagendar`: a visita marcada cujo dia passou sem atendimento (o "A reagendar" do Início, lib/portal/inicio) */
export interface ProximaPortal { data: string; numero: string | null; local?: string | null; aReagendar?: boolean }
/** Um local do plano (o do plano e os dos equipamentos cobertos), com os laudos dele */
export interface LocalDoPlanoPortal { unidadeId: string; unidadeNome: string; laudos: LaudoTela[]; /** O plano cobre equipamento nele: há documento só do local (lib/pmoc-local) */ temDocumento?: boolean }
export interface PlanoPortal {
  id: string; nome: string; unidadeId: string; unidadeNome: string; dataInicio: string; dataExpiracao: string; situacao: SituacaoPlanoPortal;
  rtNome: string | null; rtCrea: string | null; artNumero: string | null; temArt: boolean;
  /** O contato é Usuário de local e o plano cobre também locais que ele não vê: o documento e o registro do mês saem só dos dele */
  parcial?: boolean;
  /** `soDocumento`: a rota da ART não abre para o contato, mas o arquivo dela vai no fim do documento */
  artNoDocumento?: boolean;
  /** A UF do registro e o RNP do responsável técnico ligado ao plano */
  rtRegistroUf?: string | null; rtRnp?: string | null;
  /** Fiscalização: o telefone e o e-mail do RT */
  rtContato?: string | null;
  /** Fiscalização: os meses que têm relatório mensal (o registro do mês, por equipamento), do mais novo ao mais antigo */
  meses?: string[];
  /** null: sem "Ver OS" no portal (a seção não aparece) */
  feitas: OsFeitaPortal[] | null; proximas: ProximaPortal[] | null;
  /** Os laudos do local do plano */
  laudos: LaudoTela[];
  /** Os locais que o plano cobre, o do plano primeiro (o plano de vários locais é gravado num só) */
  locais: LocalDoPlanoPortal[];
  /** D-21: o plano de outro local que cobre equipamentos do local do contato — só o documento (sem OS e sem ART) */
  soDocumento?: boolean;
}

/**
 * Decisão 5 do PR C, revista pela D-27 (fiscalização): o plano com a vigência encerrada fica no portal (com o selo)
 * por 5 anos, o prazo conservador de guarda dos registros, e depois some.
 */
export const MESES_ENCERRADO_NO_PORTAL = 60;
/** O primeiro dia de expiração que ainda aparece: hoje − 5 anos (29/02 vira 28/02) */
export function limiteEncerradoNoPortal(agora = new Date()): string {
  const [a, m, d] = hojeISO(agora).split("-").map(Number);
  const alvo = new Date(Date.UTC(a, m - 1 - MESES_ENCERRADO_NO_PORTAL, 1));
  const ultimo = new Date(Date.UTC(alvo.getUTCFullYear(), alvo.getUTCMonth() + 1, 0)).getUTCDate();
  alvo.setUTCDate(Math.min(d, ultimo));
  return alvo.toISOString().slice(0, 10);
}

/**
 * O plano que o cliente pode abrir no portal (a lista, o documento e a ART): publicado, ativo, do cliente e da empresa,
 * e não encerrado há mais de 5 anos (decisão 5, D-27).
 */
export const ondePlanoDoPortal = (empresaId: string, clienteId: string, agora: Date, locais: readonly string[] | null) =>
  ({ empresaId, clienteId, ativo: true, status: "PUBLICADO" as const,
    // Acessos por local (#607): `locais` é o de `locaisDoContato` (null = todos os locais do cliente)
    unidade: { ativo: true, clienteId, ...(locais ? { id: { in: [...locais] } } : {}) },
    dataExpiracao: { gte: new Date(`${limiteEncerradoNoPortal(agora)}T00:00:00Z`) } });

/**
 * D-21 (22/12): o documento do plano também abre para o Usuário de local quando o plano cobre algum equipamento ativo
 * do local dele (o plano de 12 locais é gravado num local só). Vale só para o documento: a ART e as OS seguem pelo local do plano.
 */
export const ondeDocumentoDoPortal = (empresaId: string, clienteId: string, agora: Date, locais: readonly string[] | null) => {
  const base = ondePlanoDoPortal(empresaId, clienteId, agora, null);
  if (!locais) return base;
  return { ...base, OR: [{ unidadeId: { in: [...locais] } }, { equipamentos: { some: { equipamento: { ativo: true, unidadeId: { in: [...locais] }, unidade: { ativo: true, clienteId } } } } }] };
};

/**
 * D-21: os planos de OUTRO local que cobrem equipamentos dos locais do contato, como cartão só com o documento. O local do
 * cartão é o do contato (o primeiro coberto), com os laudos dele, que ele já via.
 */
async function planosSoDocumento(empresaId: string, clienteId: string, locais: readonly string[], jaListados: readonly string[], agora: Date): Promise<PlanoPortal[]> {
  const planos = await prisma.pmoc.findMany({
    where: { ...ondeDocumentoDoPortal(empresaId, clienteId, agora, locais), id: { notIn: [...jaListados] } },
    select: {
      id: true, nome: true, dataInicio: true, dataExpiracao: true, status: true, rtNome: true, rtCrea: true, artNumero: true, artArquivoNome: true, clienteId: true, contratoId: true, unidadeId: true, art: { select: SELECT_ARQUIVO_DA_ART }, contrato: { select: { status: true } },
      responsavelTecnico: { select: { registroUf: true, rnp: true } },
      equipamentos: { where: { equipamento: { ativo: true, unidadeId: { in: [...locais] } } }, select: { equipamento: { select: { unidade: { select: { id: true, nome: true } } } } } },
    },
    orderBy: [{ dataExpiracao: "desc" }, { nome: "asc" }],
  });
  if (!planos.length) return [];
  // Quem responde por mais de um local vê todos os dele no mesmo cartão
  const cobertos = planos.map((p) => [...new Map(p.equipamentos.flatMap((e) => (e.equipamento.unidade ? [[e.equipamento.unidade.id, e.equipamento.unidade] as const] : []))).values()]
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR", { numeric: true })));
  const [laudos, diasAviso] = await Promise.all([
    prisma.laudoQualidadeAr.findMany({ where: { empresaId, unidadeId: { in: [...new Set(cobertos.flat().map((u) => u.id))] }, ativo: true }, select: SELECT_LAUDO }),
    diasAvisoLaudo(empresaId),
  ]);
  return planos.flatMap((p, i) => {
    const [u] = cobertos[i];
    if (!u) return [];
    const meus = cobertos[i].map((x) => ({ unidadeId: x.id, unidadeNome: x.nome, laudos: laudosParaTela(laudos.filter((l) => l.unidadeId === x.id), agora, diasAviso), temDocumento: true }));
    return [{
      id: p.id, nome: p.nome, unidadeId: u.id, unidadeNome: u.nome, dataInicio: dataISO(p.dataInicio)!, dataExpiracao: dataISO(p.dataExpiracao)!,
      situacao: situacaoNoPortal(situacaoPmoc(p, agora)), rtNome: p.rtNome, rtCrea: p.rtCrea, artNumero: p.artNumero, temArt: false, artNoDocumento: !!((p.art && arquivoNoPlano(p.art, p)) || p.artArquivoNome),
      rtRegistroUf: p.responsavelTecnico?.registroUf ?? null, rtRnp: p.responsavelTecnico?.rnp ?? null,
      feitas: null, proximas: null, laudos: meus[0].laudos, locais: meus, soDocumento: true, parcial: true,
    }];
  });
}

export async function planosDoPortal(empresaId: string, clienteId: string, op: { verOS: boolean; locais: readonly string[] | null; comDocumentoDeOutroLocal?: boolean; /** Só os planos que cobrem este local, com as visitas e os laudos dele */ soLocal?: string }, agora = new Date()): Promise<PlanoPortal[]> {
  const doLocal = await planosDoLocal(empresaId, clienteId, op, agora);
  if (!op.comDocumentoDeOutroLocal || !op.locais) return doLocal;
  return [...doLocal, ...(await planosSoDocumento(empresaId, clienteId, op.soLocal ? [op.soLocal] : op.locais, doLocal.map((p) => p.id), agora))];
}

async function planosDoLocal(empresaId: string, clienteId: string, op: { verOS: boolean; locais: readonly string[] | null; soLocal?: string }, agora: Date): Promise<PlanoPortal[]> {
  const planos = await prisma.pmoc.findMany({
    where: { ...ondePlanoDoPortal(empresaId, clienteId, agora, op.locais), ...(op.soLocal ? { OR: [{ unidadeId: op.soLocal }, { equipamentos: { some: { equipamento: { ativo: true, unidadeId: op.soLocal, unidade: { ativo: true } } } } }] } : {}) },
    select: { id: true, nome: true, dataInicio: true, dataExpiracao: true, status: true, rtNome: true, rtCrea: true, artNumero: true, artArquivoNome: true, clienteId: true, contratoId: true, unidadeId: true, art: { select: SELECT_ARQUIVO_DA_ART }, responsavelTecnico: { select: { registroUf: true, rnp: true, telefone: true, email: true } },
      unidade: { select: { nome: true } }, contrato: { select: { status: true } },
      // Os outros locais do cliente que o plano cobre (o Usuário de local vê só os dele)
      equipamentos: {
        where: { equipamento: { ativo: true, unidade: { ativo: true, clienteId, empresaId, ...(op.locais ? { id: { in: [...op.locais] } } : {}) } } },
        select: { equipamento: { select: { unidade: { select: { id: true, nome: true } } } } },
      },
      _count: { select: { equipamentos: { where: { equipamento: { ativo: true, unidadeId: { notIn: [...(op.locais ?? [])] } } } } } } },
    orderBy: [{ dataExpiracao: "desc" }, { nome: "asc" }],
  });
  if (!planos.length) return [];
  const ids = planos.map((p) => p.id);
  const locaisDe = new Map(planos.map((p) => {
    const outros = new Map(p.equipamentos.flatMap((e) => (e.equipamento.unidade && e.equipamento.unidade.id !== p.unidadeId ? [[e.equipamento.unidade.id, e.equipamento.unidade.nome] as const] : [])));
    const todos = [[p.unidadeId, p.unidade.nome] as const, ...[...outros].sort((a, b) => a[1].localeCompare(b[1], "pt-BR", { numeric: true }))];
    return [p.id, op.soLocal ? todos.filter(([id]) => id === op.soLocal) : todos] as const;
  }));
  const locais = [...new Set([...locaisDe.values()].flatMap((l) => l.map(([id]) => id)))];
  const hoje = hojeISO(agora);
  // O Usuário de local vê as visitas dos locais dele, mesmo no plano que cobre outros
  const visiveis = op.soLocal ? [op.soLocal] : op.locais;
  const [execucoes, laudos, diasAviso] = await Promise.all([
    op.verOS ? prisma.pmocExecucao.findMany({
      where: { pmocId: { in: ids }, ...(visiveis ? { equipamento: { unidadeId: { in: [...visiveis] } } } : {}) },
      select: { pmocId: true, dataPrevista: true, ordemServico: { select: { id: true, numero: true, status: true, dataConclusao: true, clienteId: true, empresaId: true, previsaoConclusao: true, unidade: { select: { nome: true } },
        atividades: { where: { status: { notIn: ["CANCELADA", "CONCLUIDA"] }, dataAgendada: { not: null } }, select: { dataAgendada: true }, orderBy: { dataAgendada: "asc" }, take: 1 } } } },
    }) : Promise.resolve([]),
    prisma.laudoQualidadeAr.findMany({ where: { empresaId, unidadeId: { in: locais }, ativo: true }, select: SELECT_LAUDO }),
    diasAvisoLaudo(empresaId),
  ]);
  // A OS só aparece se for mesmo deste cliente e desta empresa (o plano pode ter mudado de mãos em algum momento)
  const daqui = (os: { clienteId: string; empresaId: string } | null) => !!os && os.clienteId === clienteId && os.empresaId === empresaId;
  const feitasIds = [...new Set(execucoes.filter((e) => daqui(e.ordemServico) && e.ordemServico!.status === "CONCLUIDA").map((e) => e.ordemServico!.id))];
  const relatorios = feitasIds.length ? await prisma.relatorioOs.findMany({
    where: { empresaId, ordemServicoId: { in: feitasIds }, escopo: "GERAL" }, select: { ordemServicoId: true, tokenPublico: true }, orderBy: { criadoEm: "desc" },
  }) : [];
  const relatorioDe = new Map<string, string>();
  for (const r of relatorios) if (!relatorioDe.has(r.ordemServicoId)) relatorioDe.set(r.ordemServicoId, r.tokenPublico);

  return planos.map((p) => {
    const s = situacaoPmoc(p, agora);
    const situacao = situacaoNoPortal(s);
    // Pausado ou encerrado pelo contrato: nada está previsto (as OS futuras foram canceladas com ele)
    const semProximas = situacao === "PAUSADO" || situacao === "CONTRATO_ENCERRADO";
    let feitas: OsFeitaPortal[] | null = null;
    let proximas: ProximaPortal[] | null = null;
    const doPlanoLocais = locaisDe.get(p.id)!;
    const variosLocais = doPlanoLocais.length > 1;
    if (op.verOS) {
      const doPlano = execucoes.filter((e) => e.pmocId === p.id);
      const vistas = new Map<string, OsFeitaPortal>();
      for (const e of doPlano) {
        const os = e.ordemServico;
        if (!daqui(os) || os!.status !== "CONCLUIDA" || vistas.has(os!.id)) continue;
        vistas.set(os!.id, { id: os!.id, numero: os!.numero, data: os!.dataConclusao ? chaveDiaCivil(os!.dataConclusao) : dataISO(e.dataPrevista), relatorio: relatorioDe.get(os!.id) ?? null, ...(variosLocais ? { local: os!.unidade?.nome ?? null } : {}) });
      }
      feitas = [...vistas.values()].sort((a, b) => (b.data ?? "").localeCompare(a.data ?? "")).slice(0, OS_FEITAS_PORTAL);
      // Próximas: o que falta fazer. Com OS, o dia é o da agenda dela (a visita remarcada vale na data nova, e a que
      // passou sem atendimento continua na lista, a reagendar); sem OS, o dia previsto no cronograma.
      const chaves = new Map<string, ProximaPortal>();
      for (const e of doPlano) {
        const os = e.ordemServico && daqui(e.ordemServico) ? e.ordemServico : null;
        if (os && (os.status === "CONCLUIDA" || os.status === "CANCELADA")) continue;
        const previsto = dataISO(e.dataPrevista)!;
        if (!os) {
          if (previsto >= hoje && !chaves.has(`dia:${previsto}`)) chaves.set(`dia:${previsto}`, { data: previsto, numero: null });
          continue;
        }
        if (chaves.has(`os:${os.id}`)) continue;
        const agenda = os.atividades[0]?.dataAgendada;
        const data = agenda ? chaveDiaBR(agenda) : os.previsaoConclusao ? chaveDiaCivil(os.previsaoConclusao) : previsto;
        chaves.set(`os:${os.id}`, { data, numero: os.numero, ...(variosLocais ? { local: os.unidade?.nome ?? null } : {}), ...(data < hoje ? { aReagendar: true } : {}) });
      }
      proximas = semProximas ? [] : [...chaves.values()].sort((a, b) => a.data.localeCompare(b.data) || (a.numero ?? "").localeCompare(b.numero ?? "")).slice(0, PROXIMAS_PORTAL);
    }
    const laudosDosLocais = doPlanoLocais.map(([unidadeId, unidadeNome]) => ({ unidadeId, unidadeNome, laudos: laudosParaTela(laudos.filter((l) => l.unidadeId === unidadeId), agora, diasAviso), temDocumento: p.equipamentos.some((e) => e.equipamento.unidade?.id === unidadeId) }));
    return {
      id: p.id, nome: p.nome, unidadeId: p.unidadeId, unidadeNome: p.unidade.nome, dataInicio: dataISO(p.dataInicio)!, dataExpiracao: dataISO(p.dataExpiracao)!, situacao,
      rtNome: p.rtNome, rtCrea: p.rtCrea, artNumero: p.artNumero, temArt: !!((p.art && arquivoNoPlano(p.art, p)) || p.artArquivoNome),
      rtRegistroUf: p.responsavelTecnico?.registroUf ?? null, rtRnp: p.responsavelTecnico?.rnp ?? null,
      rtContato: [p.responsavelTecnico?.telefone, p.responsavelTecnico?.email].map((v) => (v ?? "").trim()).filter(Boolean).join(" · ") || null,
      meses: op.locais && !laudosDosLocais.some((l) => l.temDocumento) ? [] : mesesDoRelatorio({ dataInicio: dataISO(p.dataInicio)!, dataExpiracao: dataISO(p.dataExpiracao)! }, hoje),
      feitas, proximas, ...(op.locais && p._count.equipamentos ? { parcial: true } : {}),
      laudos: laudosDosLocais[0]?.laudos ?? [], locais: laudosDosLocais,
    };
  });
}

/** Decisão 4 do PR C: um local do cliente sem plano no portal, com os laudos dele */
export interface LocalComLaudos { unidadeId: string; unidadeNome: string; laudos: LaudoTela[] }

/**
 * Os laudos da qualidade do ar dos locais do cliente que NÃO têm um plano no portal (o laudo aparece mesmo sem plano;
 * o do local com plano já está no cartão do plano). Só locais ativos do cliente, só laudos ativos.
 */
export async function laudosSemPlanoDoPortal(
  empresaId: string, clienteId: string, locaisComPlano: readonly string[], locais: readonly string[] | null, agora = new Date(),
): Promise<LocalComLaudos[]> {
  const [linhas, diasAviso] = await Promise.all([
    prisma.laudoQualidadeAr.findMany({
      // Acessos por local (#607): `locais` é o de `locaisDoContato` (null = todos os locais do cliente)
      where: { empresaId, ativo: true, unidade: { clienteId, ativo: true, empresaId, ...(locais ? { id: { in: [...locais] } } : {}) }, unidadeId: { notIn: [...locaisComPlano] } },
      select: { ...SELECT_LAUDO, unidade: { select: { nome: true } } },
    }),
    diasAvisoLaudo(empresaId),
  ]);
  const porLocal = new Map<string, { nome: string; linhas: typeof linhas }>();
  for (const l of linhas) {
    const atual = porLocal.get(l.unidadeId) ?? { nome: l.unidade.nome, linhas: [] };
    atual.linhas.push(l);
    porLocal.set(l.unidadeId, atual);
  }
  return [...porLocal.entries()]
    .map(([unidadeId, v]) => ({ unidadeId, unidadeNome: v.nome, laudos: laudosParaTela(v.linhas, agora, diasAviso) }))
    .sort((a, b) => a.unidadeNome.localeCompare(b.unidadeNome, "pt-BR"));
}
