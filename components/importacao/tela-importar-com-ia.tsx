import { redirect } from "next/navigation";
import { pode } from "@/lib/permissoes";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { TEXTO_IMPORTACAO } from "@/lib/financeiro/importacao-ia";
import { PageHeader } from "@/components/ui/page-header";
import { ImportarComIa } from "@/components/financeiro/lancamento/importar-com-ia";

/** Importar ▾ › Com ajuda da IA (?modo=ia; prova de 22/12): a fila de documentos lidos, com o módulo Frivo IA */
export async function TelaImportarComIa({ tipo }: { tipo: "receita" | "despesa" }) {
  const u = (await exigirModuloNaPagina("financeiro"))!.user!;
  if (!pode(u.permissoes, "financeiro", tipo === "receita" ? "contasReceber" : "fluxoCaixa", u.role)) redirect("/sem-permissao");
  await exigirModuloNaPagina("frivoIa");
  const t = TEXTO_IMPORTACAO[tipo];
  return (
    <div>
      <PageHeader title={t.titulo} dica={t.dica} backHref={t.lista} />
      <ImportarComIa tipo={tipo} />
    </div>
  );
}
