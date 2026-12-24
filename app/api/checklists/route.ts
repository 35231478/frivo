import { ignorarAcento } from "@/lib/busca-sem-acento";
import { NextRequest, NextResponse } from "next/server";
import { fotoDoEscritorio } from "@/lib/veiculos/checklist-foto";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { prisma } from "@/lib/prisma";
import { itensDoModeloVeiculo, itensDosChecklistsVeiculo } from "@/lib/formularios/veiculo-novo";
import { espelharVeiculoPreenchido } from "@/lib/formularios/checklist-novo";
import { respostaRefEmpresa, validarRefEmpresa } from "@/lib/ref-empresa";
import { exigirPermissao } from "@/lib/permissoes-server";
import { checklistPreenchidoSchema } from "@/lib/validations";
import { hodometrosAConferir } from "@/lib/veiculos/hodometro-server";
import { itemGeraAlerta, PAGINA_CHECKLISTS, primeiroObrigatorioFaltando, statusPelosAlertas } from "@/lib/veiculos/checklist";

const MSG_VEICULO_INATIVO = "Veículo inativo não recebe checklist. Reative o veículo antes.";
const MSG_MODELO_INATIVO = "Modelo de checklist inativo. Escolha um modelo ativo ou reative este em Frota › Checklists.";

export async function GET(req: NextRequest) {
  const guard = await exigirPermissao("veiculos", "visualizar");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const empresaId = session.user!.empresaId;
  const { searchParams } = new URL(req.url);
  const veiculoId = searchParams.get("veiculoId");
  // Por padrão só os ativos; ?inativos=1 devolve os inativados (para a aba "Inativos" e o Reativar)
  const inativos = searchParams.get("inativos") === "1";
  // A busca e "Só com alertas" valem para TODOS os checklists, não só para os já carregados; a lista vem em páginas
  // (?limite=, de 200 em 200) e o total vai no cabeçalho X-Total-Count para a tela oferecer "Mostrar mais".
  const termos = (searchParams.get("busca") ?? "").trim().split(/\s+/).filter(Boolean).slice(0, 5);
  const soAlertas = searchParams.get("alertas") === "1";
  const limite = Math.min(Math.max(Number.parseInt(searchParams.get("limite") ?? "", 10) || PAGINA_CHECKLISTS, 1), 2000);

  const where = await ignorarAcento("ChecklistPreenchido", empresaId, {
    empresaId, inativadoEm: inativos ? { not: null } : null, ...(veiculoId && { veiculoId }),
    ...(soAlertas && { status: "COM_ALERTAS" as const }),
    ...(termos.length > 0 && {
      AND: termos.map((t) => ({
        OR: [
          { veiculo: { placa: { contains: t, mode: "insensitive" as const } } },
          { veiculo: { modelo: { contains: t, mode: "insensitive" as const } } },
          { colaborador: { nome: { contains: t, mode: "insensitive" as const } } },
          { template: { nome: { contains: t, mode: "insensitive" as const } } },
        ],
      })),
    }),
  });
  const [checklists, total] = await Promise.all([prisma.checklistPreenchido.findMany({
    where,
    select: {
      id: true, status: true, criadoEm: true, editadoEm: true, inativadoEm: true, observacaoGeral: true, veiculoId: true,
      veiculo: { select: { placa: true, modelo: true } },
      colaborador: { select: { nome: true } },
      template: { select: { nome: true } },
      inativadoPor: { select: { nome: true } },
    },
    orderBy: { criadoEm: "desc" },
    take: limite,
  }), prisma.checklistPreenchido.count({ where })]);
  // A lista só precisa saber quantos itens e quantos em alerta, sem as fotos (base64) do banco (modelo novo com a
  // cópia feita; senão, as linhas de hoje)
  const ids = checklists.map((c) => c.id);
  const [itensDe, conferir] = await Promise.all([itensDosChecklistsVeiculo(empresaId, ids, { semFoto: true }), hodometrosAConferir(empresaId, ids)]);

  return NextResponse.json(
    checklists.map((c) => { const itens = itensDe.get(c.id) ?? []; return { ...c, totalItens: itens.length, alertas: itens.filter((i) => i.alerta).length, conferirKm: conferir.has(c.id) }; }),
    { headers: { "X-Total-Count": String(total) } },
  );
}

export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("veiculos", "checklist");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const empresaId = session.user!.empresaId;

  const body = await req.json().catch(() => null);
  const parsed = checklistPreenchidoSchema.safeParse(body);
  if (!parsed.success) return erroDeValidacao(parsed.error);

  const { veiculoId, templateId, observacaoGeral, itens } = parsed.data;
  const colaboradorId = ((body as { colaboradorId?: string }).colaboradorId as string) || null;

  const veiculo = await prisma.veiculo.findFirst({ where: { id: veiculoId, empresaId } });
  if (!veiculo) return NextResponse.json({ erro: "Veículo não encontrado. Atualize a página." }, { status: 404 });
  if (veiculo.status === "INATIVO") return NextResponse.json({ erro: MSG_VEICULO_INATIVO }, { status: 400 });
  // Modelo de checklist e colaborador precisam ser da mesma empresa; os itens, do próprio modelo
  try {
    await Promise.all([
      validarRefEmpresa("checklistTemplate", templateId, empresaId, "Modelo de checklist"),
      validarRefEmpresa("tecnico", colaboradorId, empresaId, "Colaborador"),
    ]);
  } catch (e) { const r = respostaRefEmpresa(e); if (r) return r; throw e; }
  // FR 2 (17/12): modelo inativo não recebe checklist novo, como o veículo inativo (a tela só oferece os ativos)
  const modelo = await prisma.checklistTemplate.findFirst({ where: { id: templateId, empresaId }, select: { ativo: true } });
  if (!modelo?.ativo) return NextResponse.json({ erro: MSG_MODELO_INATIVO }, { status: 400 });
  const itemIds = [...new Set(itens.map((i) => i.itemTemplateId))];
  // Itens do próprio modelo e ATIVOS (item removido na edição não entra em checklist novo)
  const doModelo = await itensDoModeloVeiculo(empresaId, templateId);
  const porId = new Map(doModelo.map((i) => [i.id, i]));
  if (itemIds.some((id) => !porId.has(id))) return NextResponse.json({ erro: "Item de checklist inválido. Atualize a página e tente de novo." }, { status: 400 });

  const fotos: (string | null)[] = [];
  for (const i of itens) {
    const f = fotoDoEscritorio(i.foto);
    if (!f.ok) return NextResponse.json({ erro: f.erro }, { status: 400 });
    fotos.push(f.foto);
  }

  // Como na edição (PUT) e no app do técnico: obrigatórios e alertas conferidos aqui, não confiados à tela
  const respostas = Object.fromEntries(itens.map((i) => [i.itemTemplateId, { valor: i.valor ?? null, foto: i.foto ?? null }]));
  const faltando = primeiroObrigatorioFaltando(doModelo, respostas);
  if (faltando) return NextResponse.json({ erro: faltando }, { status: 400 });
  const alertas = itens.map((i) => itemGeraAlerta(porId.get(i.itemTemplateId)!, i.valor));
  const temAlerta = alertas.some(Boolean);
  const status = statusPelosAlertas(alertas);

  const checklist = await prisma.checklistPreenchido.create({
    data: {
      empresaId,
      veiculoId,
      templateId,
      colaboradorId,
      status,
      observacaoGeral: observacaoGeral || null,
      itens: {
        create: itens.map((i, n) => ({
          itemTemplateId: i.itemTemplateId,
          valor: i.valor || null,
          foto: fotos[n],
          alerta: alertas[n],
        })),
      },
    },
  });

  await espelharVeiculoPreenchido(prisma, empresaId, checklist.id);
  return NextResponse.json({ ...checklist, temAlerta }, { status: 201 });
}
