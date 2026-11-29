/**
 * PMOC PR C (C1) — o que o CLIENTE vê do PMOC no portal: os planos PUBLICADOS (e ativos) dos locais dele, com a
 * vigência, o responsável técnico, a ART, o documento e, com "Ver OS", as OS do plano (feitas e próximas). Mais o laudo
 * da qualidade do ar do local (C3). Sempre filtrado pela empresa E pelo cliente da sessão; rascunho, plano inativo e
 * local inativo não aparecem. Nada de valor: o PMOC não tem preço, e a OS aparece só com número e data.
 */
import { prisma } from "@/lib/prisma";
import { dataISO, hojeISO, situacaoPmoc } from "@/lib/pmoc";
import { diasAvisoLaudo, laudosParaTela, SELECT_LAUDO, type LaudoTela } from "@/lib/pmoc-laudos-server";

/** Quantas OS feitas e quantas datas próximas o cartão do plano mostra */
export const OS_FEITAS_PORTAL = 12;
export const PROXIMAS_PORTAL = 6;

export type SituacaoPlanoPortal = "VIGENTE" | "A_INICIAR" | "ENCERRADO";
export const LABEL_SITUACAO_PORTAL: Record<SituacaoPlanoPortal, string> = { VIGENTE: "Vigente", A_INICIAR: "A iniciar", ENCERRADO: "Vigência encerrada" };

export interface OsFeitaPortal { id: string; numero: string; data: string | null; relatorio: string | null }
export interface ProximaPortal { data: string; numero: string | null }
export interface PlanoPortal {
  id: string; nome: string; unidadeId: string; unidadeNome: string; dataInicio: string; dataExpiracao: string; situacao: SituacaoPlanoPortal;
  rtNome: string | null; rtCrea: string | null; artNumero: string | null; temArt: boolean;
  /** null: sem "Ver OS" no portal (a seção não aparece) */
  feitas: OsFeitaPortal[] | null; proximas: ProximaPortal[] | null;
  laudos: LaudoTela[];
}

/** O plano que o cliente pode abrir no portal (para o documento e a ART): publicado, ativo, do cliente e da empresa */
export const ondePlanoDoPortal = (empresaId: string, clienteId: string) =>
  ({ empresaId, clienteId, ativo: true, status: "PUBLICADO" as const, unidade: { ativo: true, clienteId } });

export async function planosDoPortal(empresaId: string, clienteId: string, op: { verOS: boolean }, agora = new Date()): Promise<PlanoPortal[]> {
  const planos = await prisma.pmoc.findMany({
    where: ondePlanoDoPortal(empresaId, clienteId),
    select: { id: true, nome: true, unidadeId: true, dataInicio: true, dataExpiracao: true, status: true, rtNome: true, rtCrea: true, artNumero: true, artArquivoNome: true,
      unidade: { select: { nome: true } } },
    orderBy: [{ dataExpiracao: "desc" }, { nome: "asc" }],
  });
  if (!planos.length) return [];
  const ids = planos.map((p) => p.id);
  const locais = [...new Set(planos.map((p) => p.unidadeId))];
  const hoje = hojeISO(agora);
  const [execucoes, laudos, diasAviso] = await Promise.all([
    op.verOS ? prisma.pmocExecucao.findMany({
      where: { pmocId: { in: ids } },
      select: { pmocId: true, dataPrevista: true, ordemServico: { select: { id: true, numero: true, status: true, dataConclusao: true, clienteId: true, empresaId: true } } },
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
    const situacao: SituacaoPlanoPortal = s.status === "EXPIRADO" ? "ENCERRADO" : s.aIniciar ? "A_INICIAR" : "VIGENTE";
    let feitas: OsFeitaPortal[] | null = null;
    let proximas: ProximaPortal[] | null = null;
    if (op.verOS) {
      const doPlano = execucoes.filter((e) => e.pmocId === p.id);
      const vistas = new Map<string, OsFeitaPortal>();
      for (const e of doPlano) {
        const os = e.ordemServico;
        if (!daqui(os) || os!.status !== "CONCLUIDA" || vistas.has(os!.id)) continue;
        vistas.set(os!.id, { id: os!.id, numero: os!.numero, data: dataISO(os!.dataConclusao) ?? dataISO(e.dataPrevista), relatorio: relatorioDe.get(os!.id) ?? null });
      }
      feitas = [...vistas.values()].sort((a, b) => (b.data ?? "").localeCompare(a.data ?? "")).slice(0, OS_FEITAS_PORTAL);
      // Próximas: o previsto de hoje em diante que não foi feito nem cancelado (uma data por OS, ou por dia sem OS)
      const chaves = new Map<string, ProximaPortal>();
      for (const e of doPlano) {
        const data = dataISO(e.dataPrevista)!;
        if (data < hoje) continue;
        const os = e.ordemServico && daqui(e.ordemServico) ? e.ordemServico : null;
        if (os && (os.status === "CONCLUIDA" || os.status === "CANCELADA")) continue;
        const chave = os ? `os:${os.id}` : `dia:${data}`;
        if (!chaves.has(chave)) chaves.set(chave, { data, numero: os?.numero ?? null });
      }
      proximas = [...chaves.values()].sort((a, b) => a.data.localeCompare(b.data) || (a.numero ?? "").localeCompare(b.numero ?? "")).slice(0, PROXIMAS_PORTAL);
    }
    return {
      id: p.id, nome: p.nome, unidadeId: p.unidadeId, unidadeNome: p.unidade.nome, dataInicio: dataISO(p.dataInicio)!, dataExpiracao: dataISO(p.dataExpiracao)!, situacao,
      rtNome: p.rtNome, rtCrea: p.rtCrea, artNumero: p.artNumero, temArt: !!p.artArquivoNome,
      feitas, proximas,
      laudos: laudosParaTela(laudos.filter((l) => l.unidadeId === p.unidadeId), agora, diasAviso),
    };
  });
}
