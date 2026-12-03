import type { Metadata } from "next";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { prisma } from "@/lib/prisma";
import { QrcodesClient } from "./qrcodes-client";
import { espiarProximo } from "@/lib/numeracao-server";
import { rotuloParaVincular } from "@/lib/qrcode-rotulos";
import { paraLinhaQr, SELECT_LINHA_QR } from "@/lib/qrcodes/lista";

export const metadata: Metadata = { title: "QR Codes" };

export default async function QrcodesPage() {
  const session = await exigirModuloNaPagina("qrcodes");
  const empresaId = session!.user!.empresaId;

  const [qrcodes, equipamentosLivres, proximoCodigo] = await Promise.all([
    // Todas, canceladas inclusive (a tela as mostra só no filtro "Canceladas"): o filtro é o de lib/qrcodes/lista
    prisma.qrcode.findMany({ where: { empresaId }, select: SELECT_LINHA_QR, orderBy: { criadoEm: "desc" } }),
    prisma.equipamento.findMany({
      where: { empresaId, ativo: true, qrcode: null },
      select: { id: true, nome: true, marca: true, modelo: true, localizacao: true, unidade: { select: { nome: true, cliente: { select: { nome: true, nomeFantasia: true } } } } },
      orderBy: [{ marca: "asc" }, { modelo: "asc" }],
    }),
    espiarProximo(empresaId, "qrcode"), // o contador de Configurações › Numeração (só espia, não consome)
  ]);

  const lista = qrcodes.map(paraLinhaQr);

  const equipamentos = equipamentosLivres.map((e) => ({
    id: e.id,
    nome: rotuloParaVincular(e),
  }));

  return <QrcodesClient lista={lista} equipamentosLivres={equipamentos} proximoCodigo={proximoCodigo} />;
}
