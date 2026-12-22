import type { Metadata } from "next";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { pode } from "@/lib/permissoes";
import { chaveDiaBR } from "@/lib/fuso";
import { listarRecorrencias } from "@/lib/compras/recorrencia-server";
import { AbasDaTela } from "@/components/layout/abas-da-tela";
import { RecorrentesLista } from "@/components/compras/recorrentes-lista";
import { ABAS_COMPRAS } from "@/lib/compras/abas";

export const metadata: Metadata = { title: "Pedidos recorrentes" };

/**
 * Frente F, item 3: PEDIDOS DE COMPRA RECORRENTES. A rota já pede Compras › Visualizar no middleware; criar, editar,
 * pausar e gerar pedem Compras › Gerenciar (na tela e na API).
 */
export default async function RecorrentesPage() {
  const session = await exigirModuloNaPagina("compras");
  const u = session.user;
  const regras = await listarRecorrencias(u.empresaId);
  return (
    <div className="space-y-3">
      <AbasDaTela abas={ABAS_COMPRAS} />
      <RecorrentesLista inicial={regras} podeGerenciar={pode(u.permissoes, "compras", "gerenciar", u.role)} hoje={chaveDiaBR(new Date())} />
    </div>
  );
}
