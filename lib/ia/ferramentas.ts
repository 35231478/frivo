/**
 * Ferramentas (somente leitura) do assistente Frivo IA.
 *
 * Regras de segurança — valem para TODAS as ferramentas:
 * 1. Empresa e permissões vêm do `ContextoIA`, montado no servidor a partir da sessão. A IA
 *    nunca informa empresa nem usuário: esses campos não existem nos schemas de entrada.
 * 2. Cada ferramenta declara a permissão exigida (a mesma das telas/APIs). A IA só recebe as
 *    ferramentas que o perfil pode usar, e `executarFerramenta` confere de novo antes de consultar.
 * 3. Toda consulta filtra por `empresaId`. Nenhuma ferramenta grava nada (só find/count/aggregate). As da Fase 5
 *    (lib/ia/ferramentas-acoes) só PREPARAM uma proposta; gravar é o Confirmar da tela (app/api/ia/acoes).
 * 4. O que volta do banco é dado, não instrução: textos são cortados e enviados como JSON.
 */
import { artsDoContrato } from "@/lib/arts/do-contrato";
import { empresaTemModulo, permissaoDeModuloDesligado } from "@/lib/modulos/catalogo";
import { z } from "zod";
import { comEscopo } from "@/lib/escopo/proprios";
import { prisma } from "@/lib/prisma";
import { chaveDiaBR, inicioHojeBR, inicioMesBR } from "@/lib/fuso";
import { dadosFinanceiro } from "@/lib/dashboard/dados";
import { FILTRO_SEM_TECNICO } from "@/lib/os/sem-tecnico";
import { whereOsAtrasada } from "@/lib/os/prazo-execucao";
import { whereOrdensDaLista } from "@/lib/listas/filtros-server";
import {
  clientesVisiveis, dataBR, diaBR, diaOuDataBR, ehTecnico, escopoAtividades, escopoOs, filtroNumero, foraDoApp, lista as listaIA, nomeCli, num, podeCtx, t, textoCurto, verFinanceiro, type ContextoIA, type Ferramenta,
} from "@/lib/ia/base";
import { novaMemoria } from "@/lib/ia/memoria-uso";
import { acharClientesIA, acharTecnicosIA, nomeRepetido } from "@/lib/ia/nomes-server";
import { comTecnico, paraQuemPergunta } from "@/lib/ia/privacidade-app-server";
import { acharEquipamentosIA, rotuloEquipamento, lugarDoEquipamento } from "@/lib/ia/achar-equipamento-server";
import { contratoVencido } from "@/lib/contratos/vigencia";
import { equivalenteEmMeses, passoCobranca, textoFrequencia } from "@/lib/financeiro/contrato-previsao";
import { saldoDaConta } from "@/lib/financeiro/parcelas";
import { diasDoMes } from "@/lib/financeiro/relacao-contas";
import { valoresDasVendas } from "@/lib/financeiro/vendas-relatorios-server";
import { mesAtual } from "@/lib/periodo";
import { FERRAMENTAS_FASE1 } from "@/lib/ia/ferramentas-fase1";
import { LABELS_STATUS_CONTRATO, LABELS_STATUS_OS, LABELS_TIPO_CONTRATO } from "@/lib/utils";
import { FERRAMENTAS_ACOES } from "@/lib/ia/ferramentas-acoes";
import { FERRAMENTAS_CONTAS } from "@/lib/ia/ferramentas-contas";
import { FERRAMENTAS_SEMANA } from "@/lib/ia/ferramentas-semana";
import { FERRAMENTAS_FORMULARIOS } from "@/lib/ia/ferramentas-formularios";
import { FERRAMENTAS_OS } from "@/lib/ia/ferramentas-os";
import { FERRAMENTAS_ENVIO } from "@/lib/ia/enviar-orcamento-server";
import { FERRAMENTAS_ATRASO } from "@/lib/ia/avisar-atraso-server";
import { FERRAMENTAS_CHAMADO } from "@/lib/ia/aceitar-chamado-server";
import { FERRAMENTAS_SEPARAR } from "@/lib/ia/separar-material-server";
import { FERRAMENTAS_COMERCIAL } from "@/lib/ia/ferramentas-comercial";
import { FERRAMENTAS_COMPRA } from "@/lib/ia/ferramentas-compra";
import { FERRAMENTAS_CADASTRO } from "@/lib/ia/ferramentas-cadastro";
import { FERRAMENTAS_OPERACAO } from "@/lib/ia/ferramentas-operacao";
import { FERRAMENTAS_BANCO } from "@/lib/ia/ferramentas-banco";
import { FERRAMENTAS_COBRANCA } from "@/lib/ia/ferramentas-cobranca";
import { FERRAMENTAS_RELATORIO } from "@/lib/ia/ferramentas-relatorio";
import { enderecoEmLinha, localDoAtendimento } from "@/lib/tecnico/cartao";
import { FERRAMENTAS_NUMEROS } from "@/lib/ia/ferramentas-numeros";
import { FERRAMENTAS_CAMPO } from "@/lib/ia/ferramentas-campo";
import { condStatusVisualReceber } from "@/lib/listas/filtros";

export type { ContextoIA, Ferramenta, ItemListaIA, ListaIA } from "@/lib/ia/base";

const STATUS_OS = ["ABERTA", "AGUARDANDO_ATENDIMENTO", "AGENDADA", "EM_ANDAMENTO", "PAUSADA", "AGUARDANDO_PECA", "CONCLUIDA", "CANCELADA"] as const;
const ABERTAS = ["ABERTA", "AGUARDANDO_ATENDIMENTO", "AGENDADA", "EM_ANDAMENTO", "PAUSADA", "AGUARDANDO_PECA"] as const;

/** O equivalente do contrato em `meses` meses, com a conta da lista de Contratos */
const equivalente = (c: { periodicidade: string | null; intervaloMeses: number | null; valorMensal: unknown }, meses: number) =>
  equivalenteEmMeses([{ periodicidade: c.periodicidade, intervaloMeses: c.intervaloMeses, _sum: { valorMensal: c.valorMensal } }], meses);

/** A lista de OS com link, para a resposta que cita OS (todo número traz o registro) */
const listaDeOs = (titulo: string, href: string, total: number, os: { id: string; numero: string; status: string; cliente: { nome: string; nomeFantasia: string | null } | null; previsaoConclusao?: Date | null; prazoExecucao?: Date | null }[], max: number) =>
  listaIA(titulo, href, total, os.map((o) => {
    const prazo = o.prazoExecucao ?? o.previsaoConclusao;
    return { rotulo: `${o.numero} · ${nomeCli(o.cliente) ?? "Cliente"}`, detalhe: [LABELS_STATUS_OS[o.status] ?? o.status, prazo ? `prazo ${diaBR(prazo)}` : null].filter(Boolean).join(" · "), href: `/ordens/${o.id}` };
  }), max, undefined, ["OS", "OS"]);
const HREF_ATRASADAS = "/ordens?prazo=atrasadas&periodo=todos";

type MedicaoDaOs = { id: string; numero: string; status: string; valorTotal: unknown; valorLiquido: unknown; dataVencimento: Date | null; criadoEm: Date };
/**
 * As medições (faturas) da OS, uma por medição: `valor` é o da lista de faturas (já com o desconto), `valorDestaOs` a
 * soma dos itens desta OS nela e `valorDaMedicao` o total da medição (os dois lados do Pacote G)
 */
function medicoesDaOs(itens: { valorTotal: unknown; medicao: MedicaoDaOs }[]) {
  const por = new Map<string, { numero: string; status: string; valor: number; data: string | null; valorDestaOs: number; valorDaMedicao: number; vencimento: string | null }>();
  for (const i of itens) {
    const m = i.medicao;
    const atual = por.get(m.id) ?? {
      numero: m.numero, status: m.status, valor: Number(m.valorLiquido), data: dataBR(m.criadoEm),
      valorDestaOs: 0, valorDaMedicao: Number(m.valorTotal), vencimento: m.dataVencimento ? diaBR(m.dataVencimento) : null,
    };
    atual.valorDestaOs = Math.round((atual.valorDestaOs + Number(i.valorTotal)) * 100) / 100;
    por.set(m.id, atual);
  }
  return [...por.values()];
}

async function carregarOs(numero: string, ctx: ContextoIA, detalhado: boolean) {
  const fin = verFinanceiro(ctx) && !ehTecnico(ctx);
  const os = await prisma.ordemServico.findFirst({
    where: comEscopo(filtroNumero(numero, ctx.empresaId), escopoOs(ctx)),
    orderBy: { criadoEm: "desc" },
    select: {
      id: true, numero: true, chamadoNumero: true, status: true, prioridade: true, origem: true, descricao: true, observacoes: true,
      criadoEm: true, previsaoConclusao: true, dataInicio: true, dataConclusao: true,
      cliente: { select: { nome: true, nomeFantasia: true, cpfCnpj: true, endereco: true, numero: true, bairro: true, cidade: true, estado: true, cep: true } },
      unidade: { select: { nome: true, logradouro: true, numero: true, complemento: true, bairro: true, cidade: true, estado: true, cep: true, latitude: true, longitude: true } },
      contrato: { select: { numero: true, tipo: true } },
      responsavel: { select: { nome: true } },
      equipamento: { select: { id: true, nome: true, marca: true, modelo: true, numeroSerie: true, setor: true, localizacao: true } },
      atividades: {
        orderBy: { dataAgendada: "asc" },
        select: {
          titulo: true, status: true, dataAgendada: true, duracaoMin: true, observacao: true, resumo: true,
          tipoOs: { select: { nome: true } },
          tecnico: { select: { nome: true } },
          equipe: { select: { nome: true } },
          veiculo: { select: { placa: true, modelo: true } },
          tecnicosEquipe: { select: { tecnico: { select: { nome: true } } } },
          equipamentos: {
            select: {
              feito: true, feitoEm: true,
              equipamento: { select: { id: true, nome: true, marca: true, modelo: true, numeroSerie: true, setor: true, localizacao: true, capacidade: true, fluido: true } },
            },
          },
          ...(detalhado ? {
            respostas: { select: { resposta: true, arquivoUrl: true, campo: { select: { label: true, ordem: true } }, formulario: { select: { nome: true } } } },
            respostasEquipamento: {
              select: {
                resposta: true, arquivoUrl: true, campo: { select: { label: true, ordem: true } },
                equipamento: { select: { marca: true, modelo: true, numeroSerie: true } },
              },
            },
          } : {}),
        },
      },
      itensOrcamento: { select: { descricao: true, quantidade: true, valorUnitario: true, valorTotal: true, executado: true } },
      anexos: { select: { nome: true, tipo: true, criadoEm: true } },
      // A medição chega à OS pelos itens (MedicaoItem.ordemServicoId); a relação direta "medicoes" não existe mais
      ...(fin ? { medicaoItens: { select: { valorTotal: true, medicao: { select: { id: true, numero: true, status: true, valorTotal: true, valorLiquido: true, dataVencimento: true, criadoEm: true } } } } } : {}),
    },
  });
  if (!os) return { encontrada: false, mensagem: `Nenhuma OS com o número "${numero}" nesta empresa.` };

  const eqp = (e: { marca: string; modelo: string; numeroSerie: string | null; setor?: string | null; localizacao?: string | null } | null) =>
    e ? [e.marca, e.modelo, e.numeroSerie && `série ${e.numeroSerie}`, e.setor, e.localizacao].filter(Boolean).join(" · ") : null;
  const u = os.unidade;
  const equipamentos = [...new Map([os.equipamento, ...os.atividades.flatMap((a: any) => a.equipamentos.map((e: any) => e.equipamento))]
    .filter((e): e is NonNullable<typeof os.equipamento> => !!e?.id).map((e) => [e.id, e])).values()];
  return {
    encontrada: true,
    numero: os.numero, chamado: os.chamadoNumero, status: os.status, prioridade: os.prioridade, origem: os.origem,
    descricao: t(os.descricao, detalhado ? 1500 : 500), observacoes: t(os.observacoes, 500),
    cliente: nomeCli(os.cliente), ...(podeCtx(ctx, "clientes") && { documentoCliente: os.cliente?.cpfCnpj ?? null }),
    // O endereço do cartão do app: o da unidade ou, sem ele, o do cliente
    local: { unidade: u?.nome ?? null, endereco: enderecoEmLinha(localDoAtendimento({ unidade: u, cliente: os.cliente }).endereco) || null },
    contrato: os.contrato ? `${os.contrato.numero} (${os.contrato.tipo})` : null,
    responsavel: os.responsavel?.nome ?? null,
    equipamentoPrincipal: eqp(os.equipamento),
    datas: { abertura: dataBR(os.criadoEm), inicio: dataBR(os.dataInicio), previsao: diaOuDataBR(os.previsaoConclusao), conclusao: dataBR(os.dataConclusao) },
    atividades: os.atividades.map((a: any) => ({
      titulo: t(a.titulo, 150), tipo: a.tipoOs?.nome ?? null, status: a.status, agendada: dataBR(a.dataAgendada), duracaoMin: a.duracaoMin,
      tecnico: a.tecnico?.nome ?? null, equipe: a.equipe?.nome ?? null,
      outrosTecnicos: a.tecnicosEquipe.map((x: any) => x.tecnico.nome),
      veiculo: a.veiculo ? `${a.veiculo.placa} ${a.veiculo.modelo}` : null,
      observacao: t(a.observacao, detalhado ? 1000 : 300), resumoExecucao: t(a.resumo, detalhado ? 1500 : 400),
      equipamentos: a.equipamentos.map((e: any) => ({ equipamento: eqp(e.equipamento), capacidade: e.equipamento.capacidade, fluido: e.equipamento.fluido, feito: e.feito, feitoEm: dataBR(e.feitoEm) })),
      ...(detalhado ? {
        checklist: [...a.respostas].sort((x: any, y: any) => x.campo.ordem - y.campo.ordem).map((r: any) => ({
          formulario: r.formulario.nome, campo: r.campo.label, resposta: t(r.resposta, 300), temFoto: !!r.arquivoUrl,
        })),
        checklistPorEquipamento: [...a.respostasEquipamento].sort((x: any, y: any) => x.campo.ordem - y.campo.ordem).map((r: any) => ({
          equipamento: eqp(r.equipamento), campo: r.campo.label, resposta: t(r.resposta, 300), temFoto: !!r.arquivoUrl,
        })),
      } : {}),
    })),
    pecasEServicos: os.itensOrcamento.map((i) => ({
      descricao: t(i.descricao, 200), quantidade: num(i.quantidade), executado: i.executado,
      ...(fin ? { valorUnitario: num(i.valorUnitario), valorTotal: num(i.valorTotal) } : {}),
    })),
    fotosEAnexos: { quantidade: os.anexos.length, arquivos: os.anexos.slice(0, 15).map((a) => ({ nome: t(a.nome, 100), tipo: a.tipo, enviadoEm: dataBR(a.criadoEm) })) },
    // As faturas com item desta OS (medicoesDaOs)
    ...(fin && "medicaoItens" in os ? { medicoes: medicoesDaOs((os as unknown as { medicaoItens: { valorTotal: unknown; medicao: MedicaoDaOs }[] }).medicaoItens) } : {}),
    observacaoPermissao: fin ? undefined : "Valores financeiros omitidos: o perfil do usuário não tem acesso ao financeiro.",
    // O link da OS e o da ficha de cada equipamento dela
    listas: [listaIA(`${os.numero} · ${nomeCli(os.cliente) ?? "Cliente"}`, `/ordens/${os.id}`, equipamentos.length,
      podeCtx(ctx, "equipamentos") ? equipamentos.map((e) => ({ rotulo: rotuloEquipamento(e), detalhe: [e.setor, e.numeroSerie && `série ${e.numeroSerie}`].filter(Boolean).join(" · "), href: `/equipamentos/${e.id}` })) : [], 5)],
  };
}

export const FERRAMENTAS: Ferramenta[] = [
  {
    nome: "consultar_os",
    descricao: "Detalhes de UMA ordem de serviço pelo número (ex.: OS-107, OS-2026-0107, 0107 ou 107; também aceita nº de chamado CHM-...): cliente, local, equipamentos, atividades, execução, técnicos/equipe/veículo, peças/serviços, fotos/anexos, status e datas. Valores só aparecem se o perfil puder ver o financeiro.",
    entrada: z.object({ numero: textoCurto(40) }).strict(),
    schema: { type: "object", properties: { numero: { type: "string", description: "Número da OS ou do chamado" } }, required: ["numero"], additionalProperties: false },
    exige: [["ordens", "visualizar"]],
    executar: (i, ctx) => carregarOs(i.numero, ctx, false),
  },
  {
    nome: "dados_laudo_os",
    descricao: "Dados COMPLETOS de uma OS para o relatório da OS: tudo de consultar_os mais as respostas dos checklists/formulários por atividade e por equipamento. Use quando pedirem relatório, laudo ou parecer de uma OS.",
    entrada: z.object({ numero: textoCurto(40) }).strict(),
    schema: { type: "object", properties: { numero: { type: "string", description: "Número da OS ou do chamado" } }, required: ["numero"], additionalProperties: false },
    exige: [["ordens", "visualizar"]],
    executar: (i, ctx) => carregarOs(i.numero, ctx, true),
  },
  {
    nome: "listar_os",
    descricao: "Lista ordens de serviço (até 20) com filtros opcionais: status, período de agendamento (datas AAAA-MM-DD, no fuso de Brasília), nome do técnico e nome do cliente. Devolve também o total encontrado.",
    entrada: z.object({
      status: z.array(z.enum(STATUS_OS)).max(8).optional(),
      apenasAbertas: z.boolean().optional(),
      apenasAtrasadas: z.boolean().optional(),
      semTecnico: z.boolean().optional(),
      de: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      ate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      tecnico: textoCurto(80).optional(),
      cliente: textoCurto(80).optional(),
      limite: z.number().int().min(1).max(20).optional(),
    }).strict(),
    schema: {
      type: "object",
      properties: {
        status: { type: "array", items: { type: "string", enum: [...STATUS_OS] } },
        apenasAbertas: { type: "boolean", description: "Só OS não concluídas/canceladas" },
        apenasAtrasadas: { type: "boolean", description: "Só OS abertas com previsão de conclusão vencida" },
        semTecnico: { type: "boolean", description: "Só OS abertas sem técnico definido (as mesmas das Pendências)" },
        de: { type: "string", description: "Agendadas a partir de (AAAA-MM-DD)" },
        ate: { type: "string", description: "Agendadas até (AAAA-MM-DD, inclusive)" },
        tecnico: { type: "string" },
        cliente: { type: "string", description: "Parte do nome do cliente" },
        limite: { type: "integer" },
      },
      additionalProperties: false,
    },
    exige: [["ordens", "visualizar"]],
    executar: async (i, ctx) => {
      const agora = ctx.agora ?? new Date();
      // Os filtros são os da lista de OS, com os nomes da URL: a quantidade é a que o link mostra
      const sp: Record<string, string> = {};
      if (i.apenasAtrasadas) sp.prazo = "atrasadas";
      else if (i.apenasAbertas) sp.status = ABERTAS.join(",");
      else if (i.status?.length) sp.status = i.status.join(",");
      if (i.semTecnico) sp.tecnico = FILTRO_SEM_TECNICO;
      if (i.de) sp.de = i.de;
      if (i.ate) sp.ate = i.ate;
      if (!i.de && !i.ate) sp.periodo = "todos";
      const mais: any[] = [];
      // Fase 7: técnico e cliente pela busca tolerante; parecidos demais → a IA pergunta qual
      if (i.tecnico) {
        const tecs = await acharTecnicosIA(i.tecnico, ctx.empresaId);
        if (!tecs.length) return { total: 0, mostrando: 0, os: [], mensagem: `Nenhum técnico com "${t(i.tecnico, 80)}" nesta empresa.` };
        if (tecs.length > 1 && !tecs.some((x) => x.nome.toLowerCase() === i.tecnico!.trim().toLowerCase())) {
          return { total: 0, mostrando: 0, os: [], escolher: "técnico", opcoes: tecs.map((x) => x.nome), mensagem: "Há mais de um técnico com esse nome. Pergunte qual." };
        }
        const exato = tecs.find((x) => x.nome.toLowerCase() === i.tecnico!.trim().toLowerCase());
        sp.colaboradorId = exato ? exato.id : tecs[0].id;
        // Com o dia, a visita do dia tem de ser dele: na lista de OS, a pessoa e o dia são filtros separados
        if (i.de || i.ate) {
          const [ad, md, dd] = (i.de ?? "1970-01-01").split("-").map(Number);
          const [aa, ma, da] = (i.ate ?? "2999-12-31").split("-").map(Number);
          mais.push({ atividades: { some: {
            dataAgendada: { gte: inicioHojeBR(new Date(Date.UTC(ad, md - 1, dd, 12))), lt: inicioHojeBR(new Date(Date.UTC(aa, ma - 1, da, 12)), 1) },
            OR: [{ tecnicoId: sp.colaboradorId }, { tecnicosEquipe: { some: { tecnicoId: sp.colaboradorId } } }],
          } } });
        }
      }
      if (i.cliente) {
        const achados = await acharClientesIA(i.cliente, ctx.empresaId, { visiveis: clientesVisiveis(ctx), memoria: ctx.memoria });
        if (!achados.length) return { total: 0, mostrando: 0, os: [], mensagem: `Nenhum cliente com "${t(i.cliente, 80)}" nesta empresa.` };
        if (achados.length === 1) sp.clienteId = achados[0].id;
        else mais.push({ clienteId: { in: achados.map((c) => c.id) } });
      }
      const quem = { id: ctx.usuarioId, role: ctx.role, permissoes: ctx.permissoes };
      const buscar = async (p: Record<string, string>) => {
        // No app, só as OS com atividade da pessoa: a lista do escritório não conhece esse limite
        const where = { AND: [await whereOrdensDaLista(ctx.empresaId, p, agora, quem), escopoOs(ctx), ...mais] };
        const [total, linhas] = await Promise.all([
          prisma.ordemServico.count({ where }),
          prisma.ordemServico.findMany({
            where, take: i.limite ?? 10, orderBy: { criadoEm: "desc" },
            select: {
              id: true, numero: true, status: true, prioridade: true, descricao: true, previsaoConclusao: true, prazoExecucao: true,
              cliente: { select: { nome: true, nomeFantasia: true } },
              atividades: { take: 1, orderBy: { dataAgendada: "asc" }, where: { status: { not: "CANCELADA" } }, select: { dataAgendada: true, tecnico: { select: { nome: true } } } },
            },
          }),
        ]);
        return { total, linhas, href: `/ordens?${new URLSearchParams(p)}` };
      };
      const padrao = await buscar(sp);
      // A lista esconde a cancelada: quando só existe ela, a resposta diz, com o link do filtro que a mostra
      const soCanceladas = !padrao.total && !sp.status && !sp.prazo && !sp.tecnico ? await buscar({ ...sp, status: "CANCELADA" }) : null;
      const { total, linhas, href } = soCanceladas?.total ? soCanceladas : padrao;
      return {
        total, mostrando: linhas.length, ...(soCanceladas?.total && { situacao: "só canceladas" }),
        os: linhas.map((o) => ({
          numero: o.numero, cliente: nomeCli(o.cliente), status: o.status, prioridade: o.prioridade, descricao: t(o.descricao, 120),
          agendada: dataBR(o.atividades[0]?.dataAgendada), tecnico: o.atividades[0]?.tecnico?.nome ?? null, previsao: diaOuDataBR(o.previsaoConclusao),
        })),
        ...(linhas.length && { listas: [listaDeOs(soCanceladas?.total ? "OS canceladas" : i.apenasAtrasadas ? "OS atrasadas" : "Ordens de serviço", href, total, linhas, 20)] }),
      };
    },
  },
  {
    nome: "resumo_periodo",
    descricao: "Resumo operacional de hoje, da semana (segunda a domingo, a mesma semana da Agenda e das contas) ou do mês: OS abertas, atrasadas, agendadas e concluídas no período, e atividades por técnico.",
    entrada: z.object({ periodo: z.enum(["hoje", "semana", "mes"]) }).strict(),
    schema: { type: "object", properties: { periodo: { type: "string", enum: ["hoje", "semana", "mes"] } }, required: ["periodo"], additionalProperties: false },
    exige: [["ordens", "visualizar"]],
    executar: async (i, ctx) => {
      const agora = ctx.agora ?? new Date();
      // Fase 7: "semana" é a de segunda a domingo (a mesma da Agenda e da lista de contas), não os próximos 7 dias:
      // "quantas visitas tem essa semana" dava um número aqui e outro na Agenda
      const [ah, mh, dh] = chaveDiaBR(agora).split("-").map(Number);
      const desdeSegunda = (new Date(Date.UTC(ah, mh - 1, dh)).getUTCDay() + 6) % 7;
      const segunda = inicioHojeBR(agora, -desdeSegunda);
      const ini = i.periodo === "mes" ? inicioMesBR(agora) : i.periodo === "semana" ? segunda : inicioHojeBR(agora);
      const fim = i.periodo === "hoje" ? inicioHojeBR(agora, 1) : i.periodo === "semana" ? inicioHojeBR(agora, 7 - desdeSegunda) : inicioMesBR(agora, 1);
      const E = ctx.empresaId;
      const whereAtrasadas = comEscopo({ empresaId: E, status: { in: [...ABERTAS] }, OR: whereOsAtrasada(agora).OR }, escopoOs(ctx));
      const [abertas, atrasadas, concluidas, agendadas, porTecnico, asAtrasadas] = await Promise.all([
        prisma.ordemServico.count({ where: comEscopo({ empresaId: E, status: { in: [...ABERTAS] } }, escopoOs(ctx)) }),
        prisma.ordemServico.count({ where: whereAtrasadas }),
        prisma.ordemServico.count({ where: comEscopo({ empresaId: E, status: "CONCLUIDA", dataConclusao: { gte: ini, lt: fim } }, escopoOs(ctx)) }),
        prisma.atividadeOs.count({ where: { AND: [escopoAtividades(ctx)], empresaId: E, ordemServico: escopoOs(ctx), dataAgendada: { gte: ini, lt: fim }, status: { not: "CANCELADA" } } }),
        prisma.atividadeOs.groupBy({ by: ["tecnicoId", "status"], where: { AND: [escopoAtividades(ctx)], empresaId: E, ordemServico: escopoOs(ctx), dataAgendada: { gte: ini, lt: fim }, status: { not: "CANCELADA" } }, _count: { _all: true } }),
        prisma.ordemServico.findMany({ where: whereAtrasadas, orderBy: { criadoEm: "asc" }, take: 10, select: { id: true, numero: true, status: true, previsaoConclusao: true, prazoExecucao: true, cliente: { select: { nome: true, nomeFantasia: true } } } }),
      ]);
      const ids = [...new Set(porTecnico.map((g) => g.tecnicoId).filter((x): x is string => !!x))];
      const tecs = ids.length ? await prisma.tecnico.findMany({ where: { empresaId: E, id: { in: ids } }, select: { id: true, nome: true } }) : [];
      const nome = new Map(tecs.map((x) => [x.id, x.nome]));
      const linhas = new Map<string, { tecnico: string; total: number; concluidas: number }>();
      for (const g of porTecnico) {
        const k = g.tecnicoId ?? "-";
        const l = linhas.get(k) ?? { tecnico: g.tecnicoId ? nome.get(g.tecnicoId) ?? "?" : "Sem técnico", total: 0, concluidas: 0 };
        l.total += g._count._all;
        if (g.status === "CONCLUIDA") l.concluidas += g._count._all;
        linhas.set(k, l);
      }
      return {
        periodo: i.periodo, de: chaveDiaBR(ini), ate: chaveDiaBR(new Date(fim.getTime() - 1)),
        osAbertas: abertas, osAtrasadas: atrasadas, osConcluidasNoPeriodo: concluidas, atividadesAgendadasNoPeriodo: agendadas,
        atividadesPorTecnico: [...linhas.values()].sort((a, b) => b.total - a.total),
        ...(asAtrasadas.length && { listas: [listaDeOs("OS atrasadas", HREF_ATRASADAS, atrasadas, asAtrasadas, 10)] }),
      };
    },
  },
  {
    nome: "resumo_financeiro",
    descricao: "Contas a receber: vendas, faturado e recebido no mês, total a receber, vencidos (com os maiores devedores) e o que vence nos próximos 7 dias. `vendasMes` é a barra do mês no Gráfico de vendas; `faturadoMes` é a parte já cobrada, sem a mensalidade de contrato ainda prevista e sem o imposto retido.",
    entrada: z.object({}).strict(),
    schema: { type: "object", properties: {}, additionalProperties: false },
    exige: [["financeiro", "visualizar"], ["financeiro", "contasReceber"]],
    mostraValores: true,
    executar: async (_i, ctx) => {
      const agora = ctx.agora ?? new Date();
      const [resumo, vendas, vencidos] = await Promise.all([
        dadosFinanceiro(ctx.empresaId, agora),
        valoresDasVendas(ctx.empresaId, diasDoMes(mesAtual(agora)), agora),
        prisma.contaReceber.findMany({
          where: { empresaId: ctx.empresaId, excluidaEm: null, AND: [condStatusVisualReceber("VENCIDO", agora) as object] },
          select: { numero: true, status: true, valor: true, valorRecebido: true, dataVencimento: true, cliente: { select: { nome: true, nomeFantasia: true } } },
        }),
      ]);
      return {
        vendasMes: vendas.reduce((s, v) => s + Math.round(v.valor * 100), 0) / 100,
        ...resumo,
        // Pelo que falta receber (a baixa parcial já entrou)
        maioresVencidos: vencidos.map((c) => ({ titulo: c.numero, cliente: nomeCli(c.cliente), valor: saldoDaConta(c), vencimento: diaBR(c.dataVencimento) }))
          .sort((a, b) => b.valor - a.valor).slice(0, 5),
        observacao: "Valores em reais. Contas 'previstas' de contrato só entram em vendasMes (são projeção, não cobrança emitida).",
      };
    },
  },
  {
    nome: "buscar_cliente",
    descricao: "Busca clientes por nome, nome fantasia ou CPF/CNPJ (até 5): contato, cidade, contratos ativos e OS abertas.",
    entrada: z.object({ termo: textoCurto(80) }).strict(),
    schema: { type: "object", properties: { termo: { type: "string" } }, required: ["termo"], additionalProperties: false },
    exige: [["clientes", "visualizar"]],
    executar: async (i, ctx) => {
      // Fase 7: sem acento, com erro de digitação, CNPJ com ou sem pontos (lib/ia/nomes-server)
      const achados = await acharClientesIA(i.termo, ctx.empresaId, { take: 5, visiveis: clientesVisiveis(ctx), memoria: ctx.memoria });
      if (!achados.length) return { encontrados: 0, clientes: [], mensagem: `Nenhum cliente com "${t(i.termo, 80)}" nesta empresa.` };
      const lista = await prisma.cliente.findMany({
        where: { empresaId: ctx.empresaId, id: { in: achados.map((c) => c.id) } },
        take: 5, orderBy: { nome: "asc" },
        // select explícito: nunca dados de acesso ao portal (senhas)
        select: {
          id: true, nome: true, nomeFantasia: true, cpfCnpj: true, email: true, telefone: true, celular: true, ativo: true,
          unidades: { where: { ativo: true }, take: 3, select: { nome: true, cidade: true, estado: true } },
          _count: { select: { contratos: { where: { status: "ATIVO" } }, ordensServico: { where: comEscopo({ status: { in: [...ABERTAS] } }, escopoOs(ctx)) } } },
        },
      });
      return {
        encontrados: lista.length,
        clientes: lista.map((c) => ({
          nome: c.nome, nomeFantasia: c.nomeFantasia, documento: c.cpfCnpj, email: c.email, telefone: c.telefone, celular: c.celular, ativo: c.ativo,
          locais: c.unidades.map((u) => [u.nome, u.cidade, u.estado].filter(Boolean).join(" - ")),
          ...(podeCtx(ctx, "contratos", "visualizar") && { contratosAtivos: c._count.contratos }),
          ...(podeCtx(ctx, "ordens", "visualizar") && { osAbertas: c._count.ordensServico }),
        })),
        // O cadastro com o link, abaixo da resposta
        listas: [listaIA("Clientes", lista.length === 1 ? `/clientes/${lista[0].id}` : "/clientes", lista.length, lista.map((c) => ({
          rotulo: nomeCli(c) ?? c.nome, detalhe: [c.celular, c.telefone, c.email].filter(Boolean).join(" · ") || "Sem telefone no cadastro", href: `/clientes/${c.id}`,
        })), 5, undefined, ["cliente", "clientes"])],
      };
    },
  },
  {
    nome: "buscar_equipamento",
    descricao: "Busca equipamentos por nº de série, patrimônio, marca, modelo ou nome (até 8): cliente, local (unidade/setor/ambiente), garantia e quantidade de atendimentos.",
    entrada: z.object({ termo: textoCurto(80) }).strict(),
    schema: { type: "object", properties: { termo: { type: "string" } }, required: ["termo"], additionalProperties: false },
    exige: [["equipamentos", "visualizar"]],
    executar: async (i, ctx) => {
      // Fase 7 e grupo 2: "split da UTI", "o casete do salão": sem acento, com o lugar, o cliente e erro de digitação
      const achados = await acharEquipamentosIA(i.termo, ctx.empresaId);
      if (!achados.length) return { encontrados: 0, equipamentos: [], mensagem: `Nenhum equipamento com "${t(i.termo, 80)}" nesta empresa.` };
      const lista = await prisma.equipamento.findMany({
        where: { empresaId: ctx.empresaId, id: { in: achados.map((e) => e.id) } },
        take: 8, orderBy: { atualizadoEm: "desc" },
        select: {
          id: true, marca: true, modelo: true, nome: true, numeroSerie: true, patrimonio: true, tipo: true, capacidade: true, fluido: true,
          setor: true, localizacao: true, garantiaAte: true, ativo: true,
          unidade: { select: { nome: true, cliente: { select: { nome: true, nomeFantasia: true } } } },
          _count: { select: { atividades: true } },
        },
      });
      return {
        encontrados: lista.length,
        equipamentos: lista.map((e) => ({
          equipamento: [e.marca, e.modelo, e.nome].filter(Boolean).join(" "), serie: e.numeroSerie, patrimonio: e.patrimonio, tipo: e.tipo,
          capacidade: e.capacidade, fluido: e.fluido, cliente: nomeCli(e.unidade?.cliente), unidade: e.unidade?.nome ?? null,
          setor: e.setor, ambiente: e.localizacao, garantiaAte: diaBR(e.garantiaAte), ativo: e.ativo, atendimentos: e._count.atividades,
        })),
        listas: [listaIA("Equipamentos", lista.length === 1 ? `/equipamentos/${lista[0].id}` : "/equipamentos", achados.length, lista.map((e) => ({
          rotulo: rotuloEquipamento(e), detalhe: [lugarDoEquipamento(e), e.garantiaAte ? `garantia até ${diaBR(e.garantiaAte)}` : null].filter(Boolean).join(" · "), href: `/equipamentos/${e.id}`,
        })), 8, undefined, ["equipamento", "equipamentos"])],
      };
    },
  },
  {
    nome: "status_contrato",
    descricao: "Situação de contratos por número ou nome do cliente (até 5): status, tipo, vigência, valor de cada cobrança, equivalente por mês e por ano e locais cobertos.",
    entrada: z.object({ numero: textoCurto(40).optional(), cliente: textoCurto(80).optional() }).strict(),
    schema: { type: "object", properties: { numero: { type: "string" }, cliente: { type: "string" } }, additionalProperties: false },
    exige: [["contratos", "visualizar"]],
    executar: async (i, ctx) => {
      const where: any = { empresaId: ctx.empresaId };
      if (i.numero) where.numero = { contains: i.numero.trim().toUpperCase() };
      if (i.cliente) {
        const achados = await acharClientesIA(i.cliente, ctx.empresaId, { visiveis: clientesVisiveis(ctx), memoria: ctx.memoria });
        if (!achados.length) return { encontrados: 0, contratos: [], mensagem: `Nenhum cliente com "${t(i.cliente, 80)}" nesta empresa.` };
        where.clienteId = { in: achados.map((c) => c.id) };
      }
      const lista = await prisma.contrato.findMany({
        where, take: 5, orderBy: { dataInicio: "desc" },
        select: {
          id: true, numero: true, clienteId: true, status: true, tipo: true, dataInicio: true, dataFim: true, periodicidade: true, intervaloMeses: true, valorMensal: true, qtdVisitas: true, artNumero: true, artVencimento: true,
          cliente: { select: { nome: true, nomeFantasia: true } },
          unidades: { take: 5, select: { unidade: { select: { nome: true } } } },
        },
      });
      const arts = await artsDoContrato(ctx.empresaId, lista), artAtual = (id: string) => arts.get(id)?.atual?.numero ?? arts.get(id)?.digitada ?? null;
      return {
        encontrados: lista.length,
        // O status, as datas (dia civil) e os valores da lista de Contratos: o valor gravado é o de cada cobrança
        contratos: lista.map((x) => ({
          numero: x.numero, cliente: nomeCli(x.cliente), tipo: LABELS_TIPO_CONTRATO[x.tipo] ?? x.tipo,
          status: contratoVencido(x, ctx.agora) ? "Vencido" : LABELS_STATUS_CONTRATO[x.status] ?? x.status,
          inicio: diaBR(x.dataInicio), fim: diaBR(x.dataFim), cobranca: textoFrequencia(passoCobranca(x)), valorDaCobranca: num(x.valorMensal),
          ...(x.valorMensal != null ? { valorPorMes: equivalente(x, 1), valorPorAno: equivalente(x, 12) } : {}), visitas: x.qtdVisitas,
          // A ART atual; a encerrada não conta
          art: artAtual(x.id), artVencimento: artAtual(x.id) ? diaBR(x.artVencimento) : null, locais: x.unidades.map((u) => u.unidade.nome),
        })),
        ...(lista.length ? { listas: [listaIA("Contratos", lista.length === 1 ? `/contratos/${lista[0].id}` : "/contratos", lista.length, lista.map((x) => ({
          rotulo: `${x.numero} · ${nomeCli(x.cliente)}`, detalhe: x.dataFim ? `até ${diaBR(x.dataFim)}` : "sem fim", href: `/contratos/${x.id}`,
        })), 5, undefined, ["contrato", "contratos"])] } : {}),
      };
    },
  },
  ...FERRAMENTAS_FASE1,
  // Os formulários e checklists dos equipamentos (só leitura, a regra da aba Formulários da OS)
  ...FERRAMENTAS_FORMULARIOS,
  // Fase 5: só preparam (nível 2); gravar é o Confirmar da tela
  ...FERRAMENTAS_ACOES,
  // Fase 6: Sua semana (consulta e regra; as ações vêm preparadas como as da Fase 5)
  ...FERRAMENTAS_SEMANA,
  // Tarefas pelo chat, grupo 1: contas a pagar e a receber (preparar_* só propõe)
  ...FERRAMENTAS_CONTAS,
  // Tarefas pelo chat, grupo 2: OS e agenda (lib/ia/ferramentas-os prepara; lib/ia/ferramentas-operacao só lê)
  ...FERRAMENTAS_OS,
  ...FERRAMENTAS_ATRASO,
  ...FERRAMENTAS_CHAMADO,
  ...FERRAMENTAS_SEPARAR,
  // Orçamento, faturamento, contrato, cadastro e estoque (grupo 3 das tarefas pelo chat)
  ...FERRAMENTAS_COMERCIAL,
  ...FERRAMENTAS_ENVIO,
  ...FERRAMENTAS_CADASTRO,
  ...FERRAMENTAS_COMPRA,
  ...FERRAMENTAS_OPERACAO,
  // Tarefas pelo chat, grupo 4: banco, boleto, nota e contador
  ...FERRAMENTAS_BANCO,
  ...FERRAMENTAS_COBRANCA,
  // Achar um relatório pela descrição: só o link com o período, sem valor
  ...FERRAMENTAS_RELATORIO,
  // Número certo: as consultas de dinheiro e de campo que faltavam, cada uma com a função da tela (só leitura)
  ...FERRAMENTAS_NUMEROS,
  ...FERRAMENTAS_CAMPO,
];

const POR_NOME = new Map(FERRAMENTAS.map((f) => [f.nome, f]));
/** A ferramenta pelo nome (o Confirmar da Fase 5 confere de novo a permissão da que preparou) */
export const ferramentaPorNome = (nome: string) => POR_NOME.get(nome);

export function podeUsar(f: Pick<Ferramenta, "exige" | "exigeUma" | "mostraValores">, ctx: ContextoIA) {
  if (ehTecnico(ctx) && foraDoApp(f)) return false;
  if (f.exigeUma && !f.exigeUma.some(([m, a]) => podeCtx(ctx, m, a))) return false;
  return f.exige.every(([m, a]) => podeCtx(ctx, m, a) && !permissaoDeModuloDesligado(ctx.desligados, m, a));
}

/** Ferramentas que este usuário pode usar (só elas são oferecidas à IA). */
export function ferramentasDisponiveis(ctx: ContextoIA) {
  const fs = FERRAMENTAS.filter((f) => podeUsar(f, ctx));
  // Sem permissão própria (servem vários assuntos): sozinhas, não abrem o Frivo IA para o perfil
  return fs.some((f) => f.exige.length > 0) ? fs : [];
}

/** O id do módulo Frivo IA no catálogo (lib/modulos/catalogo): vendido à parte, nasce desligado. */
export const MODULO_IA = "frivoIa";

/** A empresa tem o módulo Frivo IA ligado? (sem o estado lido, não: o módulo nasce desligado) */
export const iaLigada = (ctx: Pick<ContextoIA, "desligados">) => empresaTemModulo(ctx.desligados, MODULO_IA);

/**
 * O ícone do Frivo IA no topo (decisão do Edione, 18/12; módulo desde 19/12): só com a IA configurada no servidor,
 * o módulo Frivo IA ligado na empresa e ao menos um assunto que este perfil pode perguntar. A IA não tem permissão
 * própria: cada ferramenta exige a permissão e o módulo ligado da área que consulta. Sem nenhuma, o ícone some.
 */
export function iaNoTopo(configurada: boolean, ctx: ContextoIA) {
  return configurada && iaLigada(ctx) && ferramentasDisponiveis(ctx).length > 0;
}

export type ResultadoFerramenta = { ok: true; dados: unknown } | { ok: false; erro: string };

/** O parâmetro que a IA manda como null é o mesmo que não mandar */
const semNulos = (entrada: unknown) =>
  entrada && typeof entrada === "object" && !Array.isArray(entrada)
    ? Object.fromEntries(Object.entries(entrada).filter(([, v]) => v !== null))
    : entrada ?? {};

/**
 * Executa uma ferramenta pedida pela IA. Confere de novo a permissão (defesa em profundidade:
 * a IA pode "inventar" uma ferramenta que não recebeu) e valida a entrada antes de consultar.
 */
export async function executarFerramenta(nome: string, entrada: unknown, sessao: ContextoIA): Promise<ResultadoFerramenta> {
  const ctx: ContextoIA = { ...(await comTecnico(sessao)), memoria: novaMemoria(nome) };
  const f = POR_NOME.get(nome);
  if (!f) return { ok: false, erro: `Ferramenta "${nome}" não existe.` };
  if (!podeUsar(f, ctx)) return { ok: false, erro: "O perfil deste usuário não tem permissão para esta informação." };
  const parsed = f.entrada.safeParse(semNulos(entrada));
  if (!parsed.success) return { ok: false, erro: `Parâmetros inválidos: ${parsed.error.issues.map((x) => x.message).join("; ")}` };
  try {
    // Nome repetido: a consulta pergunta qual em vez de somar os dois. As de ação e o histórico têm a regra delas (tipo do cadastro, lista com link)
    if (!nome.startsWith("preparar_") && nome !== "historico_cliente") {
      const repetido = await nomeRepetido(parsed.data as Record<string, unknown>, ctx.empresaId, clientesVisiveis(ctx));
      if (repetido) return { ok: true, dados: await paraQuemPergunta(repetido, ctx) };
    }
    const dados = await paraQuemPergunta(await f.executar(parsed.data, ctx), ctx);
    // A consulta que usou um nome aprendido diz qual foi, e o chat conta o uso depois. O cartão conta ao confirmar
    const usadas = nome.startsWith("preparar_") ? [] : ctx.memoria?.usadas ?? [];
    if (!usadas.length) return { ok: true, dados };
    ctx.anotacoes?.usos.push(...usadas.map((u) => u.id));
    return { ok: true, dados: dados && typeof dados === "object" && !Array.isArray(dados) ? { ...dados, memoriaDaEmpresa: usadas.map((u) => u.texto) } : dados };
  } catch (e) {
    console.error(`[frivo-ia] ferramenta ${nome} falhou:`, e);
    return { ok: false, erro: "Não foi possível consultar esta informação agora. Tente de novo em instantes." };
  }
}
