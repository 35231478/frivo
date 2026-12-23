import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { exigirSessao } from "@/lib/acesso/exigir-sessao";
import { pode } from "@/lib/permissoes";
import { temModulo } from "@/lib/modulos/servidor";
import { um, type ParamsUrl } from "@/lib/listagem";
import { carregarLocalizacoes } from "@/lib/localizacoes/lista-server";
import { LocalizacoesLista } from "@/components/localizacoes/localizacoes-lista";

export const metadata: Metadata = { title: "Localizações" };

/** Clientes › Localizações: os locais de atendimento de todos os clientes. Permissão: Clientes › Visualizar. */
export default async function LocalizacoesPage({ searchParams }: { searchParams: Promise<ParamsUrl> }) {
  const [session, sp] = await Promise.all([exigirSessao(), searchParams]);
  const u = session.user;
  if (!pode(u.permissoes, "clientes", "visualizar", u.role)) redirect("/sem-permissao");
  const [dados, moduloEquipamentos] = await Promise.all([carregarLocalizacoes(u.empresaId, sp), temModulo(u.empresaId, "equipamentos")]);
  return <LocalizacoesLista {...dados} q={um(sp.q)} verEquipamentos={moduloEquipamentos && pode(u.permissoes, "equipamentos", "visualizar", u.role)} />;
}
