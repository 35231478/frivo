import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { requirePortalSession, exigePermissao } from "@/lib/portal-server";
import { SemAcesso } from "@/components/portal/sem-acesso";
import { cn, formatarData, nomeMes, LABELS_TIPO_RELATORIO } from "@/lib/utils";

/** "dezembro/2026": no meio da frase, o mês em caixa baixa */
const mesMinusculo = (m: number | null | undefined) => nomeMes(m).toLocaleLowerCase("pt-BR");
import { FileText, FileSignature, ExternalLink, AlertTriangle } from "lucide-react";
import { PortalLinha, PortalSecao, PortalTitulo, PortalVazio } from "@/components/portal/portal-ui";
import { laudosSemPlanoDoPortal, planosDoPortal } from "@/lib/pmoc-portal-server";
import { PmocDoPortal } from "@/components/portal/pmoc-portal";
import { modulosDoPortal } from "@/lib/portal/modulos-server";
import { RelatorioMensalContratos } from "@/components/portal/relatorio-mensal-contrato";
import { mesesDoRelatorioDoContrato } from "@/lib/contratos/relatorio-mensal-server";
import { registroRt } from "@/lib/rt/registro";

export const metadata: Metadata = { title: "Portal — Documentos" };
export const dynamic = "force-dynamic";

export default async function PortalDocumentos() {
  const sessao = await requirePortalSession();
  if (!exigePermissao(sessao, "verDocumentos")) return <SemAcesso />;
  const { user } = sessao;
  const agora = new Date();
  const em30 = new Date(agora.getTime() + 30 * 864e5);
  // Loja de Módulos: a seção do módulo desligado some (Contratos leva as ARTs; PMOC, o plano e os laudos)
  const modulos = await modulosDoPortal(user.empresaId);

  const [relatorios, contratos, planos] = await Promise.all([
    prisma.relatorioOs.findMany({
      where: { empresaId: user.empresaId, ordemServico: { clienteId: user.clienteId }, escopo: { in: ["GERAL", "MEDICAO_COMPLETA"] } },
      select: { id: true, numero: true, tipo: true, mesReferencia: true, anoReferencia: true, tokenPublico: true, criadoEm: true },
      orderBy: { criadoEm: "desc" }, take: 100,
    }),
    !modulos.contratos ? Promise.resolve([]) : prisma.contrato.findMany({
      where: { empresaId: user.empresaId, clienteId: user.clienteId },
      select: { id: true, numero: true, tipo: true, artNumero: true, dataInicio: true, dataFim: true, documento: true, responsavelTecnico: { select: { nome: true, crea: true } } },
      orderBy: { criadoEm: "desc" },
    }),
    // PMOC PR C (C1): os planos publicados dos locais do cliente (as OS do plano só com "Ver OS")
    modulos.pmoc ? planosDoPortal(user.empresaId, user.clienteId, { verOS: exigePermissao(sessao, "verOS") }, agora) : Promise.resolve([]),
  ]);

  const arts = contratos.filter((c) => c.artNumero);
  // Decisão 4 do PR C: os laudos dos locais sem plano no portal
  const locaisSemPlano = modulos.pmoc ? await laudosSemPlanoDoPortal(user.empresaId, user.clienteId, planos.map((p) => p.unidadeId), agora) : [];

  return (
    <div className="space-y-6">
      <PortalTitulo titulo="Documentos" />

      {/* Alertas de vencimento */}
      {contratos.filter((c) => c.dataFim && c.dataFim >= agora && c.dataFim <= em30).map((c) => {
        const dias = Math.ceil(((c.dataFim as Date).getTime() - agora.getTime()) / 864e5);
        return <div key={c.id} className="bg-atencao-claro text-atencao-texto text-sm rounded-lg px-4 py-2.5 flex items-center gap-2"><AlertTriangle className="w-4 h-4 shrink-0" aria-hidden /> Contrato {c.numero} vence em {dias} dia(s).</div>;
      })}

      {modulos.pmoc && (planos.length > 0 || locaisSemPlano.length > 0) && <PmocDoPortal planos={planos} locaisSemPlano={locaisSemPlano} />}

      <PortalSecao titulo="Relatórios" apoio={relatorios.length || undefined} corpo="lista" data-documentos-relatorios>
        {relatorios.length === 0 ? <PortalVazio compacto icone={FileText} titulo="Nenhum relatório disponível" /> : relatorios.map((r) => (
          <PortalLinha
            key={r.id} href={`/relatorio/os/${r.tokenPublico}`} externo
            // C1: rótulo leigo — "Medição" é jargão interno; para o cliente é a fatura do mês
            principal={r.tipo === "MEDICAO" ? `Fatura de ${mesMinusculo(r.mesReferencia)}/${r.anoReferencia}` : `${r.numero} · ${LABELS_TIPO_RELATORIO[r.tipo] ?? r.tipo}`}
            apoio={r.tipo === "MEDICAO" ? `${r.numero} · ${formatarData(r.criadoEm)}` : `${mesMinusculo(r.mesReferencia)}/${r.anoReferencia} · ${formatarData(r.criadoEm)}`}
            direita={<ExternalLink className="w-4 h-4 text-ink-subtle" aria-hidden />}
          />
        ))}
      </PortalSecao>

      {/* Rodada 3 (PR 3): o relatório mensal do contrato para o fiscal (o contrato encerrado mantém os meses da vigência) */}
      {modulos.contratos && <RelatorioMensalContratos contratos={contratos.map((c) => ({ id: c.id, numero: c.numero, meses: mesesDoRelatorioDoContrato(c, agora) }))} />}

      {/* Sem ART, a seção não aparece (seção vazia só polui; o Início faz assim) */}
      {modulos.contratos && <div className={cn("grid gap-6", arts.length > 0 && "lg:grid-cols-2")}>
        {arts.length > 0 && (
          <PortalSecao titulo="ARTs" corpo="lista" data-documentos-arts>
            {arts.map((c) => (
              <PortalLinha key={c.id} principal={`ART ${c.artNumero}`} apoio={`Contrato ${c.numero}${c.responsavelTecnico ? ` · ${c.responsavelTecnico.nome}${c.responsavelTecnico.crea ? ` (${registroRt(c.responsavelTecnico.crea)})` : ""}` : ""}`} />
            ))}
          </PortalSecao>
        )}

        <PortalSecao titulo="Contratos" corpo="lista" data-documentos-contratos>
          {contratos.length === 0 ? <PortalVazio compacto icone={FileSignature} titulo="Nenhum contrato disponível" /> : contratos.map((c) => (
            <PortalLinha key={c.id} principal={`Contrato ${c.numero}`} apoio={`Vigência ${formatarData(c.dataInicio)} a ${c.dataFim ? formatarData(c.dataFim) : "indeterminado"}`}
              href={c.documento || undefined} externo direita={c.documento ? <ExternalLink className="w-4 h-4 text-ink-subtle" aria-hidden /> : undefined} />
          ))}
        </PortalSecao>
      </div>}
    </div>
  );
}
