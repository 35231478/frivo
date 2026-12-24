import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { prisma } from "@/lib/prisma";
import { SELECT_PMOC } from "@/lib/pmoc-server";
import { PmocEditor, type PmocDados } from "@/components/pmoc/pmoc-editor";
import { cobertoPeloPlano, serializarPmoc } from "@/lib/pmoc";
import { avisoDaArtDoPlano } from "@/lib/arts/art-server";
import { renovacoesDoPlano } from "@/lib/pmoc-renovacao-server";
import { avisoDoPlano } from "@/lib/pmoc-avisos";
import { alvoDoPlano, configPmoc, destinoDoCliente } from "@/lib/pmoc-documento-server";
import { ocorrenciasPendentes } from "@/lib/pmoc-ocorrencias-server";
import { pode } from "@/lib/permissoes";
import { LaudosQualidadeAr } from "@/components/pmoc/laudos-qualidade-ar";

export const metadata: Metadata = { title: "PMOC" };

export default async function PmocPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ aba?: string; copia?: string; criado?: string; renovado?: string }>;
}) {
  const { id } = await params;
  const { aba, copia, criado, renovado } = await searchParams;
  const session = await exigirModuloNaPagina("pmoc"); // Loja de Módulos: desligado, redireciona e explica
  // O middleware já exige pmoc.visualizar para /pmoc/*; editar/criar são checados na tela e no servidor
  const empresaId = session.user.empresaId;
  const [pmoc, config] = await Promise.all([prisma.pmoc.findFirst({ where: { id, empresaId }, select: SELECT_PMOC }), configPmoc(empresaId)]);
  if (!pmoc) notFound();
  const dados = serializarPmoc<PmocDados>(JSON.parse(JSON.stringify(pmoc)));
  // Os locais do plano (o dele primeiro): cada um tem os laudos da qualidade do ar dele
  const locais = new Map([[pmoc.unidadeId, pmoc.unidade.nome]]);
  for (const { equipamento: e } of pmoc.equipamentos) if (e.unidade && cobertoPeloPlano(e, pmoc.clienteId) && !locais.has(e.unidadeId)) locais.set(e.unidadeId, e.unidade.nome);
  const ordenados = [...locais].sort(([a, x], [b, y]) => Number(b === pmoc.unidadeId) - Number(a === pmoc.unidadeId) || x.localeCompare(y, "pt-BR", { numeric: true }));
  const [destino, pendentes, avisoArt, renovacoes] = await Promise.all([
    alvoDoPlano(pmoc).then((alvo) => destinoDoCliente(pmoc.clienteId, empresaId, alvo)), ocorrenciasPendentes(pmoc.id),
    avisoDaArtDoPlano(empresaId, pmoc.artId, pmoc.contratoId), renovacoesDoPlano(pmoc.id, empresaId),
  ]);
  const quem = session.user;
  // O aviso de vencimento de hoje já teve ciência? (aí não aparece mais no cabeçalho do plano)
  const aviso = avisoDoPlano(pmoc, config.diasAviso);
  const ciente = aviso ? await prisma.pmocAviso.findFirst({ where: { pmocId: pmoc.id, tipo: aviso.tipo, dataExpiracao: pmoc.dataExpiracao, vistoEm: { not: null } }, select: { id: true } }) : null;
  return (
    <div >
      <PmocEditor key={`${pmoc.id}-${pmoc.ativo}`} inicial={dados} abaInicial={aba} copiaRecente={copia === "1"} criadoRecente={criado === "1"} renovadoRecente={renovado === "1"} config={config} avisoArt={avisoArt} renovacao={renovacoes.at(-1) ?? null} avisoCiente={ciente && aviso ? aviso.tipo : null} destino={destino} ocorrenciasPendentes={pendentes} />
      {/* PMOC PR C (C3): o laudo da qualidade do ar é do LOCAL (o mesmo da ficha do cliente); o plano mostra o de cada local dele */}
      <div className="mt-6 rounded-card border border-surface-border bg-white p-4 space-y-6" data-laudos-do-plano>
        {ordenados.map(([unidadeId, nome]) => <LaudosQualidadeAr key={unidadeId} unidadeId={unidadeId} unidadeNome={nome}
          podeRegistrar={pode(quem.permissoes, "pmoc", "criar", quem.role)} podeExcluir={pode(quem.permissoes, "pmoc", "excluir", quem.role)}
          podeEditar={pode(quem.permissoes, "pmoc", "editar", quem.role)} />)}
      </div>
    </div>
  );
}
