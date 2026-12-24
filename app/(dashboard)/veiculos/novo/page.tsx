import type { Metadata } from "next";
import { ProtegerSaida } from "@/components/ui/proteger-saida";
import { TelaCheia } from "@/components/ui/tela-cheia";
import { redirect } from "next/navigation";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { pode } from "@/lib/permissoes";
import { CategoriaDoVeiculo } from "@/components/veiculos/aviso-sem-categoria";
import { VeiculoForm } from "@/components/forms/veiculo-form";
import { temModulo } from "@/lib/modulos/servidor";
import { semCategoriaDeVeiculo } from "@/lib/veiculos/contas-veiculo-server";
import { diasAvisoVeiculoDaEmpresa } from "@/lib/veiculos/despesas-server";

export const metadata: Metadata = { title: "Novo veículo" };

export default async function NovoVeiculoPage() {
  // Módulo da empresa (entitlement): desligado, a rota redireciona — acima do RBAC do usuário
  const session = await exigirModuloNaPagina("veiculos");
  // Cadastrar veículo (inclusive pela foto do CRLV) exige "veiculos.gerenciar"
  if (!pode(session.user.permissoes, "veiculos", "gerenciar", session.user.role)) redirect("/veiculos");
  // Despesas do veículo (PR 6): os dias de aviso da empresa e o Valor só com o Financeiro
  const empresaId = session.user.empresaId;
  const [diasAviso, geraConta, semCategoria] = await Promise.all([diasAvisoVeiculoDaEmpresa(empresaId), temModulo(empresaId, "financeiro"), semCategoriaDeVeiculo(empresaId, session.user)]);
  return (
    // Em tela cheia, como no Conta Azul: o título na barra; o X, o Cancelar e o Esc voltam para onde a pessoa estava
    <TelaCheia titulo="Novo veículo" lista="/veiculos">
      <CategoriaDoVeiculo falta={semCategoria}><ProtegerSaida><VeiculoForm diasAviso={diasAviso} geraConta={geraConta} /></ProtegerSaida></CategoriaDoVeiculo>
    </TelaCheia>
  );
}
