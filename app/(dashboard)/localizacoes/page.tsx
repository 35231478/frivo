import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { exigirSessao } from "@/lib/acesso/exigir-sessao";
import { pode } from "@/lib/permissoes";
import { mapaDeModulos } from "@/lib/modulos/servidor";
import { podeExportar } from "@/lib/acoes-massa/acoes";
import { um, type ParamsUrl } from "@/lib/listagem";
import { carregarLocalizacoes } from "@/lib/localizacoes/lista-server";
import { LocalizacoesLista } from "@/components/localizacoes/localizacoes-lista";

export const metadata: Metadata = { title: "Localizações" };

/** Clientes › Localizações: os locais de atendimento de todos os clientes. Permissão: Clientes › Visualizar. */
export default async function LocalizacoesPage({ searchParams }: { searchParams: Promise<ParamsUrl> }) {
  const [session, sp] = await Promise.all([exigirSessao(), searchParams]);
  const u = session.user;
  if (!pode(u.permissoes, "clientes", "visualizar", u.role)) redirect("/sem-permissao");
  const [dados, modulos] = await Promise.all([carregarLocalizacoes(u.empresaId, sp), mapaDeModulos(u.empresaId, ["equipamentos", "qrcodes"])]);
  const verEquipamentos = modulos.equipamentos && pode(u.permissoes, "equipamentos", "visualizar", u.role);
  return <LocalizacoesLista {...dados} q={um(sp.q)} verEquipamentos={verEquipamentos} pode={{
    exportar: podeExportar(u.permissoes, u.role, "clientes"), novo: pode(u.permissoes, "clientes", "editar", u.role),
    etiquetas: verEquipamentos && modulos.qrcodes && pode(u.permissoes, "qrcodes", "visualizar", u.role),
  }} />;
}
