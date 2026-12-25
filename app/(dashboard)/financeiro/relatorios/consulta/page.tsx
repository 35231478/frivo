import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { mapaDeModulos } from "@/lib/modulos/servidor";
import { modulosDoCatalogo, podeAbrirRelatorio } from "@/lib/financeiro/relatorios";
import { personalizadoAberto } from "@/lib/financeiro/relatorios-personalizados-server";
import { NomeNaTrilha } from "@/components/layout/nome-na-trilha";
import { modeloPorId } from "@/lib/relatorios/modelos";
import { relatorioMontado } from "@/lib/relatorios/montado-server";
import { paginaDoRelatorio } from "@/lib/relatorios/pagina";
import { MontadoView } from "@/components/relatorios/montado-view";

type Busca = { searchParams: Promise<Record<string, string | undefined>> };

export async function generateMetadata({ searchParams }: Busca): Promise<Metadata> {
  return { title: modeloPorId((await searchParams).modelo)?.nome ?? "Relatório" };
}

/** Os relatórios prontos do montador (lib/relatorios/modelos.ts): `modelo` diz qual; a permissão é a do catálogo */
export default async function RelatorioMontadoPage({ searchParams }: Busca) {
  const sp = await searchParams;
  const { user: u } = await exigirModuloNaPagina("financeiro");
  const modelo = modeloPorId(sp.modelo);
  if (!modelo) notFound();
  const modulos = await mapaDeModulos(u.empresaId, modulosDoCatalogo());
  if (!podeAbrirRelatorio(modelo.id, u, (m) => modulos[m] !== false)) redirect("/sem-permissao");
  const [{ quadro, modelo: _m, hoje: _h, ...r }, personalizado] = await Promise.all([relatorioMontado(u.empresaId, modelo, sp, u), personalizadoAberto(u, sp.personalizado, modelo.id)]);
  // A tela recebe só a página do primeiro nível; os totais e o Exportar são de tudo
  const { linhas, ...pagina } = paginaDoRelatorio(quadro.linhas, sp);
  return (
    <>
      <NomeNaTrilha id="consulta" nome={personalizado?.nome ?? modelo.nome} />
      <MontadoView key={`${modelo.id}|${personalizado?.id ?? ""}`} modelo={modelo} {...r} personalizado={personalizado} editando={sp.editar === "1"} quadro={{ ...quadro, linhas }} pagina={pagina} />
    </>
  );
}
