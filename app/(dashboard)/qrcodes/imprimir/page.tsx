import type { Metadata } from "next";
import Link from "next/link";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { prisma } from "@/lib/prisma";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { gerarQrDataUrl } from "@/lib/portal-server";
import { WHERE_QR_NAO_CANCELADO } from "@/lib/qrcode-server";
import { rotaInternaSegura } from "@/lib/permissoes";
import { ImprimirClient } from "./imprimir-client";

export const metadata: Metadata = { title: "Imprimir etiquetas" };

export default async function ImprimirQrPage({ searchParams }: { searchParams: Promise<{ ids?: string; unidades?: string; de?: string }> }) {
  const sp = await searchParams;
  const session = await exigirModuloNaPagina("qrcodes");
  const empresaId = session.user.empresaId;

  // Aberta pela ficha do equipamento, a seta volta para a ficha; pela tela de QR Codes, para a lista
  const voltar = rotaInternaSegura(sp.de) ?? "/qrcodes";
  const rotuloVoltar = voltar.startsWith("/equipamentos/") ? "Voltar ao equipamento" : voltar.startsWith("/localizacoes") ? "Voltar às localizações" : "Voltar para QR Codes";

  const ids = (sp.ids ?? "").split(",").map((s) => s.trim()).filter(Boolean);

  // Pela tela de Localizações: as etiquetas dos equipamentos ativos desses locais
  const unidades = (sp.unidades ?? "").split(",").map((s) => s.trim()).filter(Boolean).slice(0, 100);
  if (unidades.length) {
    const doLocal = await prisma.qrcode.findMany({
      where: { empresaId, ...WHERE_QR_NAO_CANCELADO, equipamento: { ativo: true, unidadeId: { in: unidades } } }, select: { id: true }, orderBy: { codigo: "asc" },
    });
    ids.push(...doLocal.map((q) => q.id));
  }

  if (ids.length === 0) {
    return (
      <div className="max-w-xl mx-auto text-center py-16 px-4" data-sem-etiquetas>
        <p className="text-ink-muted">{unidades.length ? "Nenhum equipamento com etiqueta nos locais escolhidos." : "Nenhuma etiqueta selecionada para impressão."}</p>
        <Link href={voltar} className="text-primary-600 hover:underline text-sm mt-2 inline-block">{rotuloVoltar}</Link>
      </div>
    );
  }

  const [empresa, qrcodes] = await Promise.all([
    prisma.empresa.findUnique({ where: { id: empresaId }, select: { nome: true, nomeFantasia: true, telefone: true, celular: true, email: true, site: true, logo: true } }),
    prisma.qrcode.findMany({
      where: { id: { in: ids }, empresaId, ...WHERE_QR_NAO_CANCELADO }, // etiqueta cancelada não se imprime
      include: { equipamento: { select: { marca: true, modelo: true, localizacao: true, unidade: { select: { nome: true } } } } },
    }),
  ]);

  const base = process.env.NEXTAUTH_URL || "";
  const etiquetas = await Promise.all(
    qrcodes.map(async (q) => ({
      id: q.id,
      codigo: q.codigo,
      imagem: await gerarQrDataUrl(`${base}/qr/${q.tokenPublico}`),
      equipamento: q.equipamento ? `${q.equipamento.marca} ${q.equipamento.modelo}` : null,
      local: q.equipamento?.unidade?.nome ?? q.equipamento?.localizacao ?? null,
    })),
  );

  const empresaInfo = {
    nome: empresa ? nomeExibido(empresa) : "",
    telefone: empresa?.telefone ?? empresa?.celular ?? "",
    email: empresa?.email ?? "",
    site: empresa?.site ?? "",
    logo: empresa?.logo ?? null,
  };

  return <ImprimirClient etiquetas={etiquetas} empresa={empresaInfo} voltar={voltar} rotuloVoltar={rotuloVoltar} />;
}
