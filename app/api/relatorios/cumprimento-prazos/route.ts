import { NextResponse, type NextRequest } from "next/server";
import { exigirModuloNaApi, exigirPermissao } from "@/lib/permissoes-server";
import { pode } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { respostaPdfArquivo } from "@/lib/pdf/resposta";
import { formatarCpfCnpj, formatarData, formatarDataHora } from "@/lib/utils";
import { gerarCumprimentoPdf } from "@/lib/prazos/cumprimento-pdf";
import { alvoDoRelatorio } from "@/lib/prazos/cumprimento-server";
import { comMesPadrao } from "@/lib/relatorios-operacional/abas";
import { contextoRelatorio } from "@/lib/relatorios-operacional/contexto";
import { nomesDoRelatorio } from "@/lib/relatorios-operacional/opcoes-server";
import { prazosDaTela } from "@/lib/relatorios-operacional/prazos-server";

/**
 * O RELATÓRIO DE CUMPRIMENTO DE PRAZOS em PDF — o documento que a empresa manda ao cliente.
 *
 * Mesmos parâmetros da aba Prazos dos Relatórios (período, cliente, contrato, colaborador, tipo de OS): o papel é o retrato do que está na tela,
 * nunca um segundo relatório com outra conta. `?ver=1` abre no navegador; sem isso, baixa.
 *
 * Permissão: Relatórios › Exportar. Ver a tela (Relatórios › Visualizar) não basta — mandar um
 * documento ao cliente é outro ato. E Exportar sozinho também não: é o exportar das listas (núcleo), ligado em
 * perfis que não veem os relatórios; o PDF é o retrato da tela, então pede as duas (caçada de relatórios RL2-3).
 */
export async function GET(req: NextRequest) {
  const guard = await exigirPermissao("relatorios", "exportar");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  if (!pode(u.permissoes, "relatorios", "visualizar", u.role)) return NextResponse.json({ erro: "Sem permissão para esta ação" }, { status: 403 });
  const empresaId = u.empresaId;
  // "Exportar" também é o exportar das listas (núcleo): o gate do módulo aqui é pela rota, não pela permissão
  const desligado = await exigirModuloNaApi(empresaId, "relatorios");
  if (desligado) return desligado;

  const sp = Object.fromEntries(req.nextUrl.searchParams.entries());
  const agora = new Date();
  const ctx = contextoRelatorio(u, comMesPadrao(sp, agora), agora);
  const { periodo, clienteId, contratoId } = ctx.filtros;

  const [{ linhas, resumo }, { cliente, contrato }, nomes, empresa] = await Promise.all([
    prazosDaTela(ctx),
    alvoDoRelatorio(empresaId, { clienteId, contratoId }),
    nomesDoRelatorio(ctx, null),
    prisma.empresa.findUnique({ where: { id: empresaId }, select: { nome: true, nomeFantasia: true, cnpj: true } }),
  ]);

  const arquivo = await gerarCumprimentoPdf({
    empresa: { nome: empresa?.nomeFantasia || empresa?.nome || "", cnpj: formatarCpfCnpj(empresa?.cnpj ?? "") },
    cliente: cliente ? { nome: cliente.nomeFantasia || cliente.nome, documento: formatarCpfCnpj(cliente.cpfCnpj ?? "") } : null,
    contratoNumero: contrato?.numero ?? null,
    // O recorte por colaborador ou tipo de OS vai escrito: sem isso o papel pareceria o período inteiro
    periodo: [periodo.rotulo, nomes.colaborador && `Colaborador: ${nomes.colaborador}`, nomes.tipo && `Tipo de OS: ${nomes.tipo}`].filter(Boolean).join(" · "),
    geradoEm: formatarDataHora(agora),
    resumo, linhas,
    aberturaDe: (l) => formatarData(l.abertura),
  });
  return respostaPdfArquivo(arquivo, req.nextUrl.searchParams.get("ver") === "1");
}
