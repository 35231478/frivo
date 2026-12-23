import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { mapaDeModulos, modulosDesligados } from "@/lib/modulos/servidor";
import { modulosDoCatalogo, podeAbrirRelatorio, URL_RELATORIOS } from "@/lib/financeiro/relatorios";
import { iaLigada } from "@/lib/ia/ferramentas";
import { TIPOS_PERSONALIZADO, TITULO_NOVO_PERSONALIZADO } from "@/lib/relatorios/tipos-personalizado";
import { TelaCheia } from "@/components/ui/tela-cheia";
import { NovoPersonalizado } from "@/components/relatorios/novo-personalizado";

export const metadata: Metadata = { title: TITULO_NOVO_PERSONALIZADO };

/** Relatórios › Novo relatório personalizado: o tipo do relatório e, com o Frivo IA ligado, a descrição para a IA montar */
export default async function NovoPersonalizadoPage() {
  const { user: u } = await exigirModuloNaPagina("financeiro");
  const [modulos, desligados] = await Promise.all([mapaDeModulos(u.empresaId, modulosDoCatalogo()), modulosDesligados(u.empresaId)]);
  const tipos = TIPOS_PERSONALIZADO.filter((t) => podeAbrirRelatorio(t.id, u, (m) => modulos[m] !== false));
  if (!tipos.length) redirect("/sem-permissao");
  return (
    <TelaCheia titulo={TITULO_NOVO_PERSONALIZADO} lista={URL_RELATORIOS}>
      <NovoPersonalizado tipos={tipos} comIa={!!process.env.ANTHROPIC_API_KEY && iaLigada({ desligados })} />
    </TelaCheia>
  );
}
