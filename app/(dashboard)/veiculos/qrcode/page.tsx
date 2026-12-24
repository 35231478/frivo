import type { Metadata } from "next";
import Link from "next/link";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { prisma } from "@/lib/prisma";
import { gerarQrDataUrl } from "@/lib/portal-server";
import { BUSCA_SEM_ACENTO } from "@/lib/busca-sem-acento";
import { lerFiltrosVeiculos, montarOrderByVeiculos, montarWhereVeiculos } from "@/lib/veiculo-listagem";
import { avariasEmAberto } from "@/lib/veiculos/avarias-server";
import { diasAvisoVeiculoDaEmpresa, documentosQuitados } from "@/lib/veiculos/despesas-server";
import { veiculosPertoDaRevisao } from "@/lib/veiculos/revisao-aviso-server";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { MAX_ETIQUETAS_VEICULO, urlQrDoVeiculo } from "@/lib/veiculos/qrcode";
import { ImprimirClient } from "../../qrcodes/imprimir/imprimir-client";

export const metadata: Metadata = { title: "QR Code dos veículos" };

/**
 * "Gerar QR Code" de Veículos (como no Field): a folha de etiquetas dos marcados (?ids=) ou de todos os da lista, com
 * os filtros dela. O QR leva ao checklist do veículo; quem lê entra com o próprio login. Inativo não tem etiqueta: o
 * checklist não o aceita.
 */
export default async function QrCodeVeiculosPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const session = await exigirModuloNaPagina("veiculos");
  const empresaId = session.user.empresaId;
  const ids = (typeof sp.ids === "string" ? sp.ids : "").split(",").map((s) => s.trim()).filter(Boolean);

  const f = lerFiltrosVeiculos(sp);
  const [dias, quitados, perto, avarias] = await Promise.all([diasAvisoVeiculoDaEmpresa(empresaId), documentosQuitados(empresaId), veiculosPertoDaRevisao(empresaId), avariasEmAberto(empresaId)]);
  const doFiltro = ids.length
    ? { empresaId, id: { in: ids } }
    : montarWhereVeiculos(empresaId, f, {}, dias, f.q ? await BUSCA_SEM_ACENTO.veiculos(empresaId, f.q) : [], quitados, perto, avarias.map((a) => a.veiculoId));

  const [empresa, veiculos] = await Promise.all([
    prisma.empresa.findUnique({ where: { id: empresaId }, select: { nome: true, nomeFantasia: true, telefone: true, celular: true, email: true, site: true, logo: true } }),
    prisma.veiculo.findMany({
      where: { AND: [doFiltro, { status: { not: "INATIVO" } }] },
      select: { id: true, placa: true, marca: true, modelo: true, equipe: { select: { nome: true } } },
      orderBy: montarOrderByVeiculos(f), take: MAX_ETIQUETAS_VEICULO,
    }),
  ]);

  if (veiculos.length === 0) {
    return (
      <div className="max-w-xl mx-auto text-center py-16 px-4" data-sem-etiquetas>
        <p className="text-ink-muted">Nenhum veículo disponível para gerar QR Code.</p>
        <Link href="/veiculos" className="text-primary-600 hover:underline text-sm mt-2 inline-block">Voltar para veículos</Link>
      </div>
    );
  }

  const base = process.env.NEXTAUTH_URL || "";
  const etiquetas = await Promise.all(veiculos.map(async (v) => ({
    id: v.id, codigo: v.placa, imagem: await gerarQrDataUrl(urlQrDoVeiculo(base, v.id)),
    equipamento: [v.marca, v.modelo].filter(Boolean).join(" ") || null, local: v.equipe?.nome ?? null,
  })));

  return (
    <>
    {veiculos.length >= MAX_ETIQUETAS_VEICULO && <p className="text-sm text-atencao-texto print:hidden" data-limite-etiquetas>{`Etiquetas dos primeiros ${MAX_ETIQUETAS_VEICULO} veículos. Filtre a lista para imprimir os demais.`}</p>}
    <ImprimirClient
      etiquetas={etiquetas} voltar="/veiculos" rotuloVoltar="Voltar para Veículos"
      rotulos={{ nome: "Marca e modelo", local: "Equipe", codigo: "Placa" }}
      empresa={{
        nome: empresa ? nomeExibido(empresa) : "", telefone: empresa?.telefone ?? empresa?.celular ?? "",
        email: empresa?.email ?? "", site: empresa?.site ?? "", logo: empresa?.logo ?? null,
      }}
    />
    </>
  );
}
