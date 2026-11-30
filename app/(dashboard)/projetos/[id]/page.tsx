import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { carregarProjeto, opcoesDoProjeto } from "@/lib/projetos/servidor";
import { osDaObra } from "@/lib/projetos/os-server";
import { podeVerCustoDaObra, podeVerOrigemMaoDeObra, resultadoDaObra } from "@/lib/projetos/custo-server";
import { notasSemObra, orcadoRealizadoDasObras, osConcluidasSemMaterial } from "@/lib/projetos/orcado-realizado-server";
import { ProjetoTela } from "@/components/projetos/projeto-tela";
import { financeiroDasObras } from "@/lib/projetos/medicao-financeiro-server";
import { planoMede } from "@/lib/projetos/recebimento";
import { obraTemMaterial } from "@/lib/projetos/materiais-server";
import { sugestaoDaObra } from "@/lib/projetos/sugestao-server";
import { medicoesAntigasDaObra } from "@/lib/projetos/medicao-antiga-server";

export const metadata: Metadata = { title: "Projeto" };

export default async function ProjetoPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ aba?: string; medicao?: string }> }) {
  const { id } = await params;
  const { aba, medicao } = await searchParams;
  // O middleware já exige Projetos › Visualizar para /projetos/*; editar e excluir são conferidos na tela e no servidor
  const session = await exigirModuloNaPagina("projetos");
  const empresaId = session.user!.empresaId;
  // O-2 (PR B): o custo da obra (a trilha da planilha de custo e o resultado previsto) só com Ver custo e margem
  const verCusto = podeVerCustoDaObra(session.user);
  const [projeto, opcoes] = await Promise.all([carregarProjeto(empresaId, id, { verCusto }), opcoesDoProjeto(empresaId)]);
  if (!projeto) notFound();
  const resultado = verCusto ? await resultadoDaObra(empresaId, projeto.id) : null;
  // PR B: as OS da obra (a aba, as próximas e as atrasadas do Resumo)
  const os = await osDaObra(empresaId, projeto.id);
  // O-4 (PR C): medido, a medir, faturado, recebido e retido (o Resumo), só da obra que mede
  const medicoes = planoMede(projeto.planoRecebimento) ? (await financeiroDasObras(empresaId, [projeto.id])).get(projeto.id) ?? null : null;
  // O-3 (PR A): a aba Materiais só aparece quando a planilha de custo prevê material do catálogo (caminho curto)
  const temMaterial = await obraTemMaterial(empresaId, projeto.id);
  // O-3 (PR B): o custo real (o detalhe por pessoa só com Custo de pessoal), só para quem vê o custo da obra
  // O-3 (PR C): o orçado × realizado × comprometido e os avisos de custo, só para quem vê o custo da obra
  const custoObra = verCusto ? (await orcadoRealizadoDasObras(empresaId, [projeto.id], podeVerOrigemMaoDeObra(session.user))).get(projeto.id) ?? null : null;
  const custoReal = custoObra?.custo ?? null;
  const avisosCusto = custoObra ? {
    osSemMaterial: (await osConcluidasSemMaterial(empresaId, [projeto.id])).map((o) => ({ osId: o.osId, numero: o.numero, etapa: o.etapa })),
    notasSemObra: (await notasSemObra(empresaId)).length,
    acima: custoObra.comparacao.acima,
  } : null;
  // O-5 (PR D): a sugestão de contrato ou PMOC para os equipamentos instalados (só sugere; os botões pedem a permissão)
  const sugestao = await sugestaoDaObra(empresaId, projeto.id);
  // O-6 (PR B): o que já foi faturado desta obra pela medição de Financeiro › Medições (só leitura)
  const medicoesAntigas = await medicoesAntigasDaObra(empresaId, projeto.id);
  return (
    <div className="max-w-6xl mx-auto">
      <ProjetoTela key={`${projeto.id}-${projeto.ativo}`} projeto={projeto} opcoes={opcoes} abaInicial={aba} os={os} resultado={resultado}
        medicoes={medicoes} medicaoInicial={medicao ?? null} temMaterial={temMaterial} custoReal={custoReal}
        comparacao={custoObra?.comparacao ?? null} avisosCusto={avisosCusto} sugestao={sugestao} medicoesAntigas={medicoesAntigas} />
    </div>
  );
}
