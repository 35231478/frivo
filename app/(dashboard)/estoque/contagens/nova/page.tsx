import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { pode } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { pessoasQueContam } from "@/lib/estoque/contagem-server";
import { controlaEstoqueVeiculo } from "@/lib/estoque/veiculo";
import { garantirLocalPrincipal } from "@/lib/estoque/locais-server";
import { FormInventario, type LocalInventario } from "@/components/estoque/contagem/form-inventario";
import { ProtegerSaida } from "@/components/ui/proteger-saida";
import { TelaCheia } from "@/components/ui/tela-cheia";

export const metadata: Metadata = { title: "Novo inventário" };

/** NOVO INVENTÁRIO em tela cheia, em etapas (Estoque › Aprovar contagem). `?via=planilha`: as quantidades vêm de uma planilha; `?veiculo=`: o local já vem escolhido */
export default async function NovoInventarioPage({ searchParams }: { searchParams: Promise<{ via?: string; veiculo?: string }> }) {
  const u = (await exigirModuloNaPagina("estoque"))!.user!;
  if (!pode(u.permissoes, "estoque", "aprovarContagem", u.role)) redirect("/sem-permissao");
  const sp = await searchParams;
  const planilha = sp.via === "planilha";
  await garantirLocalPrincipal(u.empresaId);
  // Desligado, a contagem de um veículo trocaria o saldo da empresa inteira pelo que está nele: o veículo não é opção
  const [ligado, locais, veiculos, categorias, pessoas] = await Promise.all([
    controlaEstoqueVeiculo(u.empresaId),
    prisma.localEstoque.findMany({ where: { empresaId: u.empresaId, OR: [{ ativo: true }, { principal: true }] }, orderBy: [{ principal: "desc" }, { nome: "asc" }], select: { id: true, nome: true, principal: true } }),
    prisma.veiculo.findMany({ where: { empresaId: u.empresaId, status: { not: "INATIVO" } }, orderBy: { placa: "asc" }, select: { id: true, placa: true, modelo: true } }),
    prisma.categoriaProduto.findMany({ where: { empresaId: u.empresaId, ativo: true }, orderBy: { nome: "asc" }, select: { id: true, nome: true } }),
    pessoasQueContam(u.empresaId),
  ]);
  const opcoes: LocalInventario[] = [
    ...locais.map((l) => ({ id: l.principal ? "" : l.id, tipo: l.principal ? "ALMOXARIFADO" as const : "LOCAL" as const, nome: l.nome })),
    ...(ligado ? veiculos : []).map((v) => ({ id: v.id, tipo: "VEICULO" as const, nome: `${v.placa} · ${v.modelo}` })),
  ];
  return (
    <TelaCheia titulo={planilha ? "Novo inventário via planilha" : "Novo inventário"} lista="/estoque/contagens">
      <ProtegerSaida><FormInventario planilha={planilha} veiculoInicial={sp.veiculo} veiculosDesligados={!ligado && veiculos.length > 0} locais={opcoes} categorias={categorias} pessoas={pessoas} usuarioId={u.id} /></ProtegerSaida>
    </TelaCheia>
  );
}
