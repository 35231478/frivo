import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { pode } from "@/lib/permissoes";
import { usuarioVeCustoDeCompra } from "@/lib/estoque/custo-acesso";
import { localPadrao } from "@/lib/estoque/locais";
import { locaisDaEmpresa } from "@/lib/estoque/locais-server";
import { ehTipoManual } from "@/lib/estoque/movimentacao-manual";
import { FormMovimentacao } from "@/components/estoque/form-movimentacao";
import { ProtegerSaida } from "@/components/ui/proteger-saida";
import { TelaCheia } from "@/components/ui/tela-cheia";

export const metadata: Metadata = { title: "Nova movimentação" };

/** NOVA MOVIMENTAÇÃO em tela cheia, como no Conta Azul. O tipo, o produto e o local podem vir escolhidos no link */
export default async function NovaMovimentacaoPage({ searchParams }: { searchParams: Promise<{ tipo?: string; produto?: string; local?: string; para?: string }> }) {
  const u = (await exigirModuloNaPagina("estoque")).user;
  if (!pode(u.permissoes, "estoque", "gerenciar", u.role)) redirect("/sem-permissao");
  const { tipo, produto, local, para } = await searchParams;
  const veCusto = usuarioVeCustoDeCompra(u);
  const locais = await locaisDaEmpresa(u.empresaId);
  return (
    <TelaCheia titulo="Nova movimentação" lista="/estoque/movimentacoes">
      <ProtegerSaida>
        <FormMovimentacao
          locais={locais} veCusto={veCusto} produtoInicial={produto} localInicial={locais.some((l) => l.id === local) ? local : undefined} paraInicial={locais.some((l) => l.id === para && l.id !== (local ?? localPadrao(locais)?.id)) ? para : undefined}
          tipoInicial={ehTipoManual(tipo) && (tipo !== "CUSTO_MEDIO" || veCusto) ? tipo : "ENTRADA"}
        />
      </ProtegerSaida>
    </TelaCheia>
  );
}
