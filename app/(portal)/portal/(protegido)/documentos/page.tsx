import { artsDoContrato } from "@/lib/arts/do-contrato";
import { numeroArt } from "@/lib/arts/rotulo";
import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { requirePortalSession, exigePermissao, locaisDoPortal } from "@/lib/portal-server";
import { escopoDoContrato, escopoDoLocal, locaisDoContato } from "@/lib/portal/escopo-local";
import { SemAcesso } from "@/components/portal/sem-acesso";
import { cn, formatarData, nomeMes, COR_STATUS_CONTRATO, LABELS_STATUS_CONTRATO, LABELS_TIPO_RELATORIO } from "@/lib/utils";

/** "dezembro/2026": no meio da frase, o mês em caixa baixa */
const mesMinusculo = (m: number | null | undefined) => nomeMes(m).toLocaleLowerCase("pt-BR");
import { ExternalLink, AlertTriangle } from "lucide-react";
import { PortalLinha, PortalSecao, PortalTitulo } from "@/components/portal/portal-ui";
import { laudosSemPlanoDoPortal, planosDoPortal } from "@/lib/pmoc-portal-server";
import { PmocDoPortal } from "@/components/portal/pmoc-portal";
import { modulosDoPortal } from "@/lib/portal/modulos-server";
import { RelatorioMensalContratos } from "@/components/portal/relatorio-mensal-contrato";
import { mesesDoRelatorioDoContrato } from "@/lib/contratos/relatorio-mensal-server";
import { registroCompletoRt } from "@/lib/rt/registro";
import { diasAteDiaCivil, hojeDiaCivil } from "@/lib/fuso";
import { servicoParaOCliente } from "@/lib/portal/inicio";
import { FiltroLocalPortal } from "@/components/portal/filtro-local-portal";
import { linkDoRelatorioNoPortal } from "@/lib/portal/paginas-publicas";
import { PrimeiraVez } from "@/components/ui/sem-dado";

const LIMITE_RELATORIOS = 100;

/** PC-15: "vence hoje", "vence amanhã", "vence em 12 dias" (o fim do contrato é um dia civil) */
function textoDoVencimento(dias: number): string {
  if (dias <= 0) return "vence hoje";
  if (dias === 1) return "vence amanhã";
  return `vence em ${dias} dias`;
}

export const metadata: Metadata = { title: "Portal · Documentos" };
export const dynamic = "force-dynamic";

export default async function PortalDocumentos(props: { searchParams?: Promise<Record<string, string | string[] | undefined>> }) {
  const sessao = await requirePortalSession();
  if (!exigePermissao(sessao, "verDocumentos")) return <SemAcesso />;
  const { user } = sessao;
  const agora = new Date();
  const hoje = hojeDiaCivil(agora);
  const em30 = hojeDiaCivil(agora, 30);
  // Loja de Módulos: a seção do módulo desligado some (Contratos leva as ARTs; PMOC, o plano e os laudos)
  const modulos = await modulosDoPortal(user.empresaId);
  // PC-19: o filtro de local (só um local do próprio cliente vale; outro valor na URL é ignorado)
  // Acessos por local (#607): o Usuário de local só vê os locais dele (no filtro, nos relatórios, no PMOC e nos contratos)
  const locais = await locaisDoPortal(user, { soAtivos: true });
  const meusLocais = locaisDoContato(user);
  const pedido = (await props?.searchParams)?.local;
  const local = typeof pedido === "string" && locais.some((l) => l.id === pedido) ? pedido : "";

  const [relatoriosLidos, contratos, planosTodos, contratosDaLoja] = await Promise.all([
    prisma.relatorioOs.findMany({
      // SEG-11: a medição completa é o valor do serviço: só para quem tem "Ver valores"
      // Caçada PC5-9: o relatório da OS cancelada abre em "Documento cancelado": não entra na lista
      where: { empresaId: user.empresaId, ordemServico: { status: { not: "CANCELADA" }, clienteId: user.clienteId, unidadeId: local || undefined, ...escopoDoLocal(user) }, escopo: { in: exigePermissao(sessao, "verValores") ? ["GERAL", "MEDICAO_COMPLETA"] : ["GERAL"] } },
      select: {
        id: true, numero: true, tipo: true, mesReferencia: true, anoReferencia: true, tokenPublico: true, criadoEm: true,
        // PC-16: o serviço e o local da OS, para o cliente saber de que visita é o relatório
        ordemServico: { select: { numero: true, dataConclusao: true, descricao: true, unidade: { select: { nome: true } }, tipoProblema: { select: { nome: true } }, atividades: { where: { status: { not: "CANCELADA" } }, select: { tipoOs: { select: { nome: true } } } } } },
      },
      orderBy: { criadoEm: "desc" }, take: LIMITE_RELATORIOS,
    }),
    !modulos.contratos ? Promise.resolve([]) : prisma.contrato.findMany({
      // Decisão 7 do #607: o contrato que cobre outro local fica fora para o Usuário de local
      where: { empresaId: user.empresaId, clienteId: user.clienteId, ...escopoDoContrato(user) },
      select: { id: true, numero: true, tipo: true, status: true, artNumero: true, dataInicio: true, dataFim: true, documento: true, unidades: { select: { unidade: { select: { id: true, nome: true } } } }, responsavelTecnico: { select: { nome: true, crea: true, registroUf: true, rnp: true } } },
      orderBy: { criadoEm: "desc" },
    }),
    // PMOC PR C (C1): os planos publicados dos locais do cliente (as OS do plano só com "Ver OS")
    modulos.pmoc ? planosDoPortal(user.empresaId, user.clienteId, { verOS: exigePermissao(sessao, "verOS"), locais: meusLocais, comDocumentoDeOutroLocal: true, soLocal: local || undefined }, agora) : Promise.resolve([]),
    // O gerente da loja: o relatório mensal sai também do contrato que cobre outros locais, só com os locais dele
    !modulos.contratos || !meusLocais ? Promise.resolve([]) : prisma.contrato.findMany({
      where: { empresaId: user.empresaId, clienteId: user.clienteId, unidades: { some: { unidadeId: { in: meusLocais } } }, NOT: escopoDoContrato(user) },
      select: { id: true, numero: true, dataInicio: true, dataFim: true, unidades: { where: { unidadeId: { in: meusLocais } }, select: { unidade: { select: { id: true, nome: true } } } } },
      orderBy: { criadoEm: "desc" },
    }),
  ]);

  // A data é a do serviço (o relatório pode ser gerado dias depois), e a ordem segue a data mostrada
  const relatorios = relatoriosLidos.map((r) => ({ ...r, dia: (r.tipo !== "MEDICAO" && r.ordemServico?.dataConclusao) || r.criadoEm }))
    .sort((a, b) => b.dia.getTime() - a.dia.getTime());

  // Só a ART atual de cada contrato: a encerrada não aparece (lib/arts/do-contrato)
  const artsPorContrato = await artsDoContrato(user.empresaId, contratos.map((c) => ({ id: c.id, clienteId: user.clienteId, artNumero: c.artNumero })));
  const arts = contratos.flatMap((c) => { const a = artsPorContrato.get(c.id), numero = a?.atual?.numero ?? a?.digitada; return numero ? [{ ...c, artNumero: numero }] : []; });
  // Decisão 4 do PR C: os laudos dos locais sem plano no portal
  const locaisSemPlanoTodos = modulos.pmoc ? await laudosSemPlanoDoPortal(user.empresaId, user.clienteId, planosTodos.flatMap((p) => p.locais.map((l) => l.unidadeId)), meusLocais, agora) : [];
  // Com o filtro, só os planos que cobrem o local escolhido (o plano de vários locais é gravado num só)
  const planos = local ? planosTodos.filter((p) => p.locais.some((l) => l.unidadeId === local)) : planosTodos;
  const locaisSemPlano = local ? locaisSemPlanoTodos.filter((l) => l.unidadeId === local) : locaisSemPlanoTodos;
  const nomeDoLocal = locais.find((l) => l.id === local)?.nome;

  return (
    <div className="space-y-6">
      <PortalTitulo titulo="Documentos" acoes={<FiltroLocalPortal locais={locais} valor={local} />} />

      {/* Alertas de vencimento */}
      {/* Só o contrato em vigor avisa que vence: o suspenso, o cancelado e o encerrado dizem o status na lista */}
      {contratos.filter((c) => c.status === "ATIVO" && c.dataFim && c.dataFim >= hoje && c.dataFim <= em30).map((c) => (
        <div key={c.id} className="bg-atencao-claro text-atencao-texto text-sm rounded-lg px-4 py-2.5 flex items-center gap-2" data-contrato-vencendo>
          <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden /> Contrato {c.numero} {textoDoVencimento(diasAteDiaCivil(c.dataFim, agora) ?? 0)}.
        </div>
      ))}

      {modulos.pmoc && (planos.length > 0 || locaisSemPlano.length > 0) && <PmocDoPortal planos={planos} local={local || null} locaisSemPlano={locaisSemPlano} podePedir={exigePermissao(sessao, "abrirChamados")} />}

      <PortalSecao titulo="Relatórios" apoio={relatorios.length || undefined} corpo="lista" data-documentos-relatorios>
        {relatorios.length === 0 ? <PrimeiraVez compacto frase={nomeDoLocal ? `Nenhum relatório de ${nomeDoLocal}.` : "Nenhum relatório disponível."} texto="O relatório de cada serviço concluído aparece aqui." /> : relatorios.map((r) => {
          const os = r.ordemServico;
          // PC-16: o título é o serviço (o mesmo dos Chamados); o número, o local e o dia ficam de apoio, sem "·"
          const servico = os ? servicoParaOCliente({ tipos: os.atividades.map((a) => a.tipoOs?.nome), tipoProblema: os.tipoProblema?.nome, descricao: os.descricao }) : null;
          return (
            <PortalLinha
              key={r.id} href={linkDoRelatorioNoPortal(r.tokenPublico)} externo data-relatorio-portal={os?.numero ?? r.numero}
              // C1: rótulo leigo — "Medição" é jargão interno; para o cliente é a fatura do mês
              principal={r.tipo === "MEDICAO" ? `Fatura de ${mesMinusculo(r.mesReferencia)}/${r.anoReferencia}` : servico ?? (LABELS_TIPO_RELATORIO[r.tipo] ?? r.tipo)}
              apoio={
                <span className="flex gap-x-3 truncate">
                  {/* Relatório único (d): o número é o da OS (o REL-n fica só no banco) */}
                  <span className="font-mono">{os?.numero ?? r.numero}</span>
                  {r.tipo !== "MEDICAO" && !local && os?.unidade && <span className="truncate">{os.unidade.nome}</span>}
                  <span className="tabular-nums">{formatarData(r.dia)}</span>
                </span>
              }
              direita={<ExternalLink className="w-4 h-4 text-ink-subtle" aria-hidden />}
            />
          );
        })}
        {relatorios.length >= LIMITE_RELATORIOS && (
          <p className="px-5 py-2.5 border-t border-surface-linha text-xs text-ink-muted" data-relatorios-limite>Mostrando os {LIMITE_RELATORIOS} relatórios mais recentes.</p>
        )}
      </PortalSecao>

      {/* Rodada 3 (PR 3): o relatório mensal do contrato para o fiscal (o contrato encerrado mantém os meses da vigência) */}
      {modulos.contratos && <RelatorioMensalContratos contratos={[
        ...contratos.map((c) => ({ id: c.id, numero: c.numero, meses: mesesDoRelatorioDoContrato(c, agora), locais: c.unidades.map((u) => u.unidade) })),
        ...contratosDaLoja.map((c) => ({ id: c.id, numero: c.numero, meses: mesesDoRelatorioDoContrato(c, agora), locais: c.unidades.map((u) => u.unidade), soPorLocal: true })),
      ]} />}

      {/* Sem ART, a seção não aparece (seção vazia só polui; o Início faz assim) */}
      {modulos.contratos && <div className={cn("grid gap-6", arts.length > 0 && "lg:grid-cols-2")}>
        {arts.length > 0 && (
          <PortalSecao titulo="ARTs" corpo="lista" data-documentos-arts>
            {arts.map((c) => (
              <PortalLinha key={c.id} principal={`ART ${numeroArt(c.artNumero)}`} apoio={`Contrato ${c.numero}${c.responsavelTecnico ? ` · ${c.responsavelTecnico.nome}${registroCompletoRt(c.responsavelTecnico) ? ` (${registroCompletoRt(c.responsavelTecnico)})` : ""}` : ""}`} />
            ))}
          </PortalSecao>
        )}

        <PortalSecao titulo="Contratos" corpo="lista" data-documentos-contratos>
          {contratos.length === 0 ? <PrimeiraVez compacto frase="Nenhum contrato disponível." texto="O contrato de manutenção aparece aqui quando houver." /> : contratos.map((c) => (
            <PortalLinha key={c.id} principal={`Contrato ${c.numero}`} apoio={`Vigência ${formatarData(c.dataInicio)} a ${c.dataFim ? formatarData(c.dataFim) : "indeterminado"}`}
              href={c.documento || undefined} externo data-status-contrato={c.status}
              direita={<>
                {/* O cliente vê se o contrato está em vigor (antes só a vigência: o suspenso parecia ativo) */}
                <span className={cn("text-xs font-semibold px-2.5 py-1 rounded-full", COR_STATUS_CONTRATO[c.status] ?? "bg-surface-linha text-ink-muted")}>
                  {LABELS_STATUS_CONTRATO[c.status] ?? c.status}
                </span>
                {c.documento && <ExternalLink className="w-4 h-4 text-ink-subtle" aria-hidden />}
              </>} />
          ))}
        </PortalSecao>
      </div>}
    </div>
  );
}
