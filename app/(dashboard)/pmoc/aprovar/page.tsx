import type { Metadata } from "next";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { pode } from "@/lib/permissoes";
import { MesaRt } from "@/components/pmoc/mesa-rt";

export const metadata: Metadata = { title: "Aprovações do RT" };

export default async function AprovacoesDoRtPage() {
  const session = await exigirModuloNaPagina("pmoc"); // Loja de Módulos: desligado, redireciona e explica
  const { permissoes, role } = session.user;
  return <MesaRt podeEditar={pode(permissoes, "pmoc", "editar", role)} />;
}
