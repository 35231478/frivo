import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { exigirSessao } from "@/lib/acesso/exigir-sessao";
import { pode } from "@/lib/permissoes";
import { mapaDeModulos } from "@/lib/modulos/servidor";
import { carregarLocal } from "@/lib/localizacoes/ficha-server";
import { NomeNaTrilha } from "@/components/layout/nome-na-trilha";
import { PainelSobreLista } from "@/components/listagem/painel-sobre-lista";
import { FichaLocalizacao } from "@/components/localizacoes/ficha-localizacao";

export const metadata: Metadata = { title: "Localização" };

/** O local aberto, com as abas do Field: Geral, Vínculos, Atendimento, Anexos e Histórico */
export default async function LocalizacaoPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ aba?: string }> }) {
  const [{ id }, { aba }, session] = await Promise.all([params, searchParams, exigirSessao()]);
  const u = session.user;
  if (!pode(u.permissoes, "clientes", "visualizar", u.role)) redirect("/sem-permissao");
  const modulos = await mapaDeModulos(u.empresaId, ["equipamentos", "contratos", "pmoc", "projetos", "qrcodes", "ordens"]);
  const ve = (modulo: string) => modulos[modulo] !== false && pode(u.permissoes, modulo, "visualizar", u.role);
  const dados = await carregarLocal(u.empresaId, id, { equipamentos: ve("equipamentos"), contratos: ve("contratos"), pmoc: ve("pmoc"), projetos: ve("projetos") });
  if (!dados) notFound();
  return (
    <PainelSobreLista titulo={`Localização ${dados.local.nome}`} rotaLista="/localizacoes">
      <NomeNaTrilha id={dados.local.id} nome={dados.local.nome} />
      <FichaLocalizacao {...dados} abaInicial={aba} podeEditar={pode(u.permissoes, "clientes", "editar", u.role)} novaOs={modulos.ordens !== false && pode(u.permissoes, "ordens", "criar", u.role)} verEtiquetas={ve("equipamentos") && ve("qrcodes")} />
    </PainelSobreLista>
  );
}
