import Link from "next/link";
import type { Metadata } from "next";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { prisma } from "@/lib/prisma";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { gerarQrDataUrl } from "@/lib/portal-server";
import { WHERE_QR_NAO_CANCELADO } from "@/lib/qrcode-server";
import { rotaInternaSegura } from "@/lib/permissoes";
import { rotuloDaVolta, textosDaEtiqueta } from "@/lib/qrcode-textos";
import { ImprimirClient } from "./imprimir-client";
import { PrimeiraVez } from "@/components/ui/sem-dado";

export const metadata: Metadata = { title: "Imprimir etiquetas" };

export default async function ImprimirQrPage({ searchParams }: { searchParams: Promise<{ ids?: string; unidades?: string; obra?: string; de?: string }> }) {
  const sp = await searchParams;
  const session = await exigirModuloNaPagina("qrcodes");
  const empresaId = session.user.empresaId;

  // Aberta pela ficha do equipamento, a seta volta para a ficha; pela tela de QR Codes, para a lista
  const voltar = rotaInternaSegura(sp.de) ?? "/qrcodes";
  const rotuloVoltar = rotuloDaVolta(voltar);

  const ids = (sp.ids ?? "").split(",").map((s) => s.trim()).filter(Boolean);

  // Pela tela de Localizações: as etiquetas dos equipamentos ativos desses locais; pela entrega da obra, as dos dela
  const unidades = (sp.unidades ?? "").split(",").map((s) => s.trim()).filter(Boolean).slice(0, 100);
  const obra = sp.obra?.trim();
  if (unidades.length || obra) {
    const doLocal = await prisma.qrcode.findMany({
      where: { empresaId, ...WHERE_QR_NAO_CANCELADO, equipamento: { ativo: true, ...(obra ? { projetoId: obra } : { unidadeId: { in: unidades } }) } }, select: { id: true }, orderBy: { codigo: "asc" },
    });
    ids.push(...doLocal.map((q) => q.id));
  }

  if (ids.length === 0) {
    return (
      <PrimeiraVez frase={obra ? "Nenhum equipamento com etiqueta nesta obra." : unidades.length ? "Nenhum equipamento com etiqueta nos locais escolhidos." : "Nenhuma etiqueta selecionada para impressão."} acao={<Link href={voltar} className="btn-secondary">{rotuloVoltar}</Link>} data-sem-etiquetas />
    );
  }

  const [empresa, qrcodes] = await Promise.all([
    prisma.empresa.findUnique({ where: { id: empresaId }, select: { nome: true, nomeFantasia: true, telefone: true, celular: true, email: true, site: true, logo: true } }),
    prisma.qrcode.findMany({
      where: { id: { in: ids }, empresaId, ...WHERE_QR_NAO_CANCELADO }, // etiqueta cancelada não se imprime
      orderBy: { codigo: "asc" },
      include: { equipamento: { select: { marca: true, modelo: true, patrimonio: true, setor: true, localizacao: true, unidade: { select: { nome: true } } } } },
    }),
  ]);

  const base = process.env.NEXTAUTH_URL || "";
  const etiquetas = await Promise.all(
    qrcodes.map(async (q) => ({
      id: q.id,
      codigo: q.codigo,
      imagem: await gerarQrDataUrl(`${base}/qr/${encodeURIComponent(q.tokenPublico)}`),
      ...textosDaEtiqueta(q.equipamento),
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
