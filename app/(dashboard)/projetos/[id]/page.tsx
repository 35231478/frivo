import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { carregarProjeto, opcoesDoProjeto } from "@/lib/projetos/servidor";
import { filtroOrdens } from "@/lib/escopo/proprios";
import { osDaObra } from "@/lib/projetos/os-server";
import { hojeNaObra } from "@/lib/projetos/hoje-na-obra-server";
import { SITUACOES_COM_ANDAMENTO, type Situacao } from "@/lib/projetos/regras";
import { podeVerCustoDaObra, podeVerOrigemMaoDeObra, resultadoDaObra } from "@/lib/projetos/custo-server";
import { contarNotasSemObra, orcadoRealizadoDasObras, materialSemBaixa, osConcluidasSemMaterial } from "@/lib/projetos/orcado-realizado-server";
import { ProjetoTela } from "@/components/projetos/projeto-tela";
import { financeiroDasObras } from "@/lib/projetos/medicao-financeiro-server";
import { planoMede } from "@/lib/projetos/recebimento";
import { obraTemMaterial } from "@/lib/projetos/materiais-server";
import { sugestaoDaObra } from "@/lib/projetos/sugestao-server";
import { medicoesAntigasDaObra } from "@/lib/projetos/medicao-antiga-server";

export const metadata: Metadata = { title: "Obra" };

export default async function ProjetoPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ aba?: string; medicao?: string }> }) {
  const { id } = await params;
  const { aba, medicao } = await searchParams;
  // O middleware já exige Projetos › Visualizar para /projetos/*; editar e excluir são conferidos na tela e no servidor
  const session = await exigirModuloNaPagina("projetos");
  const empresaId = session.user!.empresaId;
  // O-2 (PR B): o custo da obra (a trilha da planilha de custo e o resultado previsto) só com Ver custo e margem
  const verCusto = podeVerCustoDaObra(session.user);
  const [projeto, opcoes] = await Promise.all([carregarProjeto(empresaId, id, { verCusto }), opcoesDoProjeto(empresaId, id)]);
  if (!projeto) notFound();
  // O quadro "Hoje na obra" do Resumo sai junto com as cargas abaixo e só é esperado no fim
  const quadroHoje = SITUACOES_COM_ANDAMENTO.includes(projeto.situacao as Situacao) ? hojeNaObra(empresaId, projeto.id, filtroOrdens(session.user)) : null;
  // PRJ-02: as cargas da obra são independentes entre si; vão juntas, numa rodada só
  const [resultado, os, financeiro, temMaterial, custos, osSemMaterial, semBaixa, qtdNotasSemObra, sugestao, medicoesAntigas] = await Promise.all([
    verCusto ? resultadoDaObra(empresaId, projeto.id) : null,
    // PR B: as OS da obra (a aba, as próximas e as atrasadas do Resumo)
    osDaObra(empresaId, projeto.id, filtroOrdens(session.user)),
    // O-4 (PR C): medido, a medir, faturado, recebido e retido (o Resumo), só da obra que mede
    planoMede(projeto.planoRecebimento) ? financeiroDasObras(empresaId, [projeto.id]) : null,
    // O-3 (PR A): a aba Materiais só aparece quando a planilha de custo prevê material do catálogo (caminho curto)
    obraTemMaterial(empresaId, projeto.id),
    // O-3 (PR B/C): o custo real e o orçado × realizado × comprometido, só para quem vê o custo da obra
    verCusto ? orcadoRealizadoDasObras(empresaId, [projeto.id], podeVerOrigemMaoDeObra(session.user)) : null,
    verCusto ? osConcluidasSemMaterial(empresaId, [projeto.id]) : null,
    verCusto ? materialSemBaixa(empresaId, projeto.id) : null,
    verCusto ? contarNotasSemObra(empresaId) : 0,
    // O-5 (PR D): a sugestão de contrato ou PMOC para os equipamentos instalados (só sugere; os botões pedem a permissão)
    sugestaoDaObra(empresaId, projeto.id),
    // O-6 (PR B): o que já foi faturado desta obra pela medição de Financeiro › Medições (só leitura)
    medicoesAntigasDaObra(empresaId, projeto.id),
  ]);
  const medicoes = financeiro?.get(projeto.id) ?? null;
  const custoObra = custos?.get(projeto.id) ?? null;
  const custoReal = custoObra?.custo ?? null;
  const avisosCusto = custoObra ? {
    osSemMaterial: (osSemMaterial ?? []).map((o) => ({ osId: o.osId, numero: o.numero, etapa: o.etapa })),
    semBaixa: semBaixa ?? undefined,
    notasSemObra: qtdNotasSemObra,
    acima: custoObra.comparacao.acima,
  } : null;
  return (
    <div >
      <ProjetoTela key={`${projeto.id}-${projeto.ativo}`} projeto={projeto} opcoes={opcoes} abaInicial={aba} os={os} resultado={resultado}
        medicoes={medicoes} medicaoInicial={medicao ?? null} temMaterial={temMaterial} custoReal={custoReal}
        comparacao={custoObra?.comparacao ?? null} avisosCusto={avisosCusto} sugestao={sugestao} medicoesAntigas={medicoesAntigas} hojeNaObra={await quadroHoje} />
    </div>
  );
}
