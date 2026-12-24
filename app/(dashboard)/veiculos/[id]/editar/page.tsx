import type { Metadata } from "next";
import { ProtegerSaida } from "@/components/ui/proteger-saida";
import { notFound } from "next/navigation";
import { paraLocalBR } from "@/lib/fuso";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { semCategoriaDeVeiculo } from "@/lib/veiculos/contas-veiculo-server";
import { CategoriaDoVeiculo } from "@/components/veiculos/aviso-sem-categoria";
import { pode } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { PainelSobreLista } from "@/components/listagem/painel-sobre-lista";
import { CabecalhoVeiculo } from "@/components/veiculos/cabecalho-veiculo";
import { NomeNaTrilha } from "@/components/layout/nome-na-trilha";
import { VeiculoForm } from "@/components/forms/veiculo-form";
import { temModulo } from "@/lib/modulos/servidor";
import { avariasEmAberto } from "@/lib/veiculos/avarias-server";
import { osMarcadasDoVeiculo } from "@/lib/veiculos/os-marcadas-server";
import { contasDaFicha, diasAvisoVeiculoDaEmpresa, documentosQuitados } from "@/lib/veiculos/despesas-server";

export const metadata: Metadata = { title: "Editar veículo" };

export default async function EditarVeiculoPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ aba?: string }> }) {
  const { id } = await params;
  // `?aba=documentos|checklists`: o sino abre a ficha direto no aviso (Leva I.2)
  const { aba } = await searchParams;
  // Módulo da empresa (entitlement): desligado, a rota redireciona — acima do RBAC do usuário
  const session = await exigirModuloNaPagina("veiculos");
  const empresaId = session.user.empresaId;

  const veiculo = await prisma.veiculo.findFirst({
    where: { id, empresaId },
    include: {
      documentos: { orderBy: { criadoEm: "asc" } },
      colaboradoresPadrao: { where: { ativo: true }, orderBy: { nome: "asc" }, select: { id: true, nome: true } },
      manutencoes: { orderBy: { dataRealizacao: "desc" }, include: { fornecedor: { select: { id: true, nome: true } } } },
      // Só os ativos: o inativado sai do histórico e das ocorrências (a aba lista os inativos à parte)
      checklists: {
        where: { inativadoEm: null },
        orderBy: { criadoEm: "desc" },
        include: {
          colaborador: { select: { nome: true } },
          itens: { where: { alerta: true }, include: { itemTemplate: { select: { descricao: true } } } },
        },
      },
    },
  });
  if (!veiculo) notFound();

  // Ocorrências de alertas por item (alertas recorrentes)
  const contagem = new Map<string, number>();
  for (const c of veiculo.checklists) {
    for (const it of c.itens) {
      const desc = it.itemTemplate.descricao;
      contagem.set(desc, (contagem.get(desc) ?? 0) + 1);
    }
  }
  const ocorrencias = Array.from(contagem.entries())
    .map(([descricao, count]) => ({ descricao, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  // Despesas do veículo (PR 6): os dias de aviso da empresa; o Valor só com o Financeiro; o link da conta, de quem o vê
  const u = session.user;
  const [diasAviso, geraConta, quitados, osMarcadas, avarias] = await Promise.all([diasAvisoVeiculoDaEmpresa(empresaId), temModulo(empresaId, "financeiro"), documentosQuitados(empresaId), osMarcadasDoVeiculo(empresaId, veiculo.id, u), avariasEmAberto(empresaId, [veiculo.id])]);
  const contasDespesa = geraConta && pode(u.permissoes, "financeiro", "visualizar", u.role)
    ? await contasDaFicha(empresaId, [...veiculo.documentos, ...veiculo.manutencoes].map((d) => d.contaPagarId))
    : {};
  const semCategoria = await semCategoriaDeVeiculo(empresaId, u);
  // D-44: lançar a manutenção é criar conta a pagar (a permissão da Nova despesa)
  const lancaManutencao = geraConta && pode(u.permissoes, "financeiro", "visualizar", u.role) && pode(u.permissoes, "financeiro", "fluxoCaixa", u.role);

  const initialData = {
    ...veiculo,
    proximaRevisaoData: veiculo.proximaRevisaoData ? veiculo.proximaRevisaoData.toISOString() : null,
    seguroVencimento: veiculo.seguroVencimento ? veiculo.seguroVencimento.toISOString() : null,
    manutencoes: veiculo.manutencoes.map((m) => ({
      ...m,
      custo: m.custo != null ? Number(m.custo) : null,
      dataRealizacao: m.dataRealizacao.toISOString(),
      proximaData: m.proximaData ? m.proximaData.toISOString() : null,
    })),
    documentos: veiculo.documentos.map((d) => ({
      tipo: d.tipo, nome: d.nome, arquivoUrl: d.arquivoUrl,
      dataVencimento: d.dataVencimento ? d.dataVencimento.toISOString() : null,
      valor: d.valor != null ? Number(d.valor) : null, contaPagarId: d.contaPagarId,
      // D-43: pago; vale enquanto a data for esta
      pago: quitados.includes(d.id),
      dataInicioValidade: d.dataInicioValidade ? d.dataInicioValidade.toISOString() : null,
      infracaoEm: paraLocalBR(d.infracaoEm) || null, condutorId: d.condutorId,
    })),
    checklists: veiculo.checklists.map((c) => ({
      id: c.id, status: c.status, criadoEm: c.criadoEm.toISOString(),
      colaborador: c.colaborador ? { nome: c.colaborador.nome } : null,
    })),
  };

  return (
    <PainelSobreLista titulo={`Veículo ${veiculo.placa}`} rotaLista="/veiculos">
    <CategoriaDoVeiculo falta={semCategoria}>
    <div>
      <NomeNaTrilha id={veiculo.id} nome={veiculo.placa} />
      <CabecalhoVeiculo id={veiculo.id} placa={veiculo.placa} descricao={[veiculo.marca, veiculo.modelo].filter(Boolean).join(" ")} ativo={veiculo.status !== "INATIVO"} />
      {veiculo.status === "INATIVO" && (
        <div data-aviso-inativo className="mb-4 bg-surface-page border border-surface-border text-ink rounded-card px-4 py-3 text-sm">
          Este veículo está <strong>inativo</strong>: não aparece na lista padrão nem no checklist. Use “Reativar” para voltar a usá-lo.
        </div>
      )}
      <ProtegerSaida><VeiculoForm abaInicial={aba} diasAviso={diasAviso} geraConta={geraConta} contasDespesa={contasDespesa} lancaManutencao={lancaManutencao} osMarcadas={osMarcadas} avarias={avarias}
        key={veiculo.status} initialData={initialData} ocorrencias={ocorrencias}
        somenteLeitura={!pode(session.user.permissoes, "veiculos", "gerenciar", session.user.role)}
      /></ProtegerSaida>
    </div>
    </CategoriaDoVeiculo>
    </PainelSobreLista>
  );
}
