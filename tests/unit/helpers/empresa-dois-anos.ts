/**
 * Empresa fictícia de dois anos (janeiro de 2025 a dezembro de 2026), sorteada com semente fixa: cada rodada monta os
 * mesmos registros. Serve à prova dos relatórios que o dono usa para decidir (tests/unit/prova-decisao-dois-anos-pg).
 * Só grava registros; nenhuma conta de relatório é feita aqui. "Hoje" é 30/12/2026.
 *
 * Agosto de 2025 não tem movimento nenhum. Há atividade que termina às 23h30 do último dia do ano, OS reaberta, OS
 * cancelada, venda cancelada depois de faturada, reembolso ao técnico, conta rateada em duas categorias, fatura de várias
 * OS com ISS retido, receita parcelada, colaborador demitido e admitido no meio do período e produto parado.
 */
import type { PrismaClient } from "@prisma/client";
import { calcularRetencoes, camposDaMedicao } from "@/lib/financeiro/retencoes";

export const HOJE_DOIS_ANOS = new Date("2026-12-30T15:00:00.000Z");
export const MES_PARADO = "2025-08";
export const MESES_DOIS_ANOS = Array.from({ length: 24 }, (_, i) => `${2025 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`);

/** Gerador com semente (mulberry32) */
export function sorteio(semente: number) {
  let a = semente >>> 0;
  const f = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return { f, int: (de: number, ate: number) => de + Math.floor(f() * (ate - de + 1)), um: <T,>(l: readonly T[]) => l[Math.floor(f() * l.length)], chance: (p: number) => f() < p };
}

const dia = (d: string) => new Date(`${d}T00:00:00.000Z`);
/** O instante de uma hora de Brasília */
const hora = (d: string, h: string) => new Date(`${d}T${h}:00.000-03:00`);
const c2 = (n: number) => Math.round(n * 100) / 100;

export async function montarEmpresaDoisAnos(prisma: PrismaClient, empresaId: string, semente = 20261224) {
  const s = sorteio(semente);
  const id = (x: string) => `${empresaId}-${x}`;
  const valor = (de: number, ate: number) => s.int(de * 100, ate * 100) / 100;

  await prisma.empresa.create({ data: { id: empresaId, nome: "Clima Dois Anos (fictícia)", cnpj: `00.000.000/0001-${empresaId.length}`, email: `${empresaId}@ficticio.test` } });
  const usuarios = ["uAdmin", "uVera", "uVitor"];
  await prisma.usuario.createMany({ data: usuarios.map((u) => ({ id: id(u), empresaId, nome: u.slice(1), email: `${empresaId}-${u}@ficticio.test`, senha: "x", role: u === "uAdmin" ? "ADMIN" as const : "OPERADOR" as const })) });
  await prisma.configuracao.create({ data: { empresaId, comissaoQuando: "RECEBIMENTO" } });

  /* ── Pessoas e custo ── */
  const pessoas = [
    { k: "ana", nome: "Ana Fictícia", salario: 3210.55, vt: 220, va: 550, plano: 180.9 },
    { k: "bruno", nome: "Bruno Fictício", salario: 2875.4, vt: 0, va: 480, plano: 0 },
    { k: "caio", nome: "Caio Fictício", salario: 2432.1, vt: 198.7, va: 480, plano: 0, demitido: "2026-06-17" },
    { k: "davi", nome: "Davi Fictício", salario: 6400, pj: true },
    { k: "elza", nome: "Elza Fictícia", salario: 2950.35, vt: 160, va: 480, plano: 180.9, admitido: "2026-02-09" },
    { k: "fabio", nome: "Fábio Fictício", salario: 0, diaria: 210.5, dias: 18 },
  ];
  await prisma.tecnico.createMany({ data: pessoas.map((p, i) => ({
    id: id(p.k), empresaId, nome: p.nome, cpf: String(i), telefone: "1", salario: p.salario || null, dataAdmissao: dia(p.admitido ?? "2024-03-01"),
    ...(p.demitido && { dataDemissao: dia(p.demitido), ativo: false }),
  })) });
  await prisma.colaboradorFolha.createMany({ data: pessoas.map((p) => ({
    empresaId, colaboradorId: id(p.k), regime: p.pj ? "PJ" as const : p.diaria ? "DIARISTA" as const : "CLT" as const, horasMes: p.diaria ? 144 : 220,
    valorDiaria: p.diaria ?? null, diasMes: p.dias ?? null, valeTransporte: p.vt ?? null, valeAlimentacao: p.va ?? null, planoSaude: p.plano ?? null,
  })) });
  // Hora extra, bônus e desconto do mês
  const lancamentos = MESES_DOIS_ANOS.filter((m) => m !== MES_PARADO).flatMap((competencia) => ["HORA_EXTRA", "BONUS", "DESCONTO"].filter(() => s.chance(0.5)).map((tipo) => ({
    empresaId, colaboradorId: id(s.um(["ana", "bruno", "davi"])), competencia, tipo, valor: valor(20, 400), data: dia(`${competencia}-10`), criadoPorNome: "Admin",
  })));
  await prisma.folhaLancamento.createMany({ data: lancamentos as never });

  /* ── Clientes, contratos, obras, veículos e produtos ── */
  const clientes = Array.from({ length: 12 }, (_, i) => id(`c${i + 1}`));
  await prisma.cliente.createMany({ data: clientes.map((c, i) => ({ id: c, empresaId, nome: `Cliente Fictício ${String(i + 1).padStart(2, "0")}`, cpfCnpj: String(i + 1) })) });
  const contratos = [1, 2, 3, 4].map((n) => ({ id: id(`ct${n}`), clienteId: clientes[n - 1], mensal: valor(900, 4200) }));
  await prisma.contrato.createMany({ data: contratos.map((c, i) => ({ id: c.id, empresaId, clienteId: c.clienteId, numero: `CT-${i + 1}`, tipo: "MANUTENCAO_PREVENTIVA" as const, dataInicio: dia("2025-01-01"), valorMensal: c.mensal })) });
  const obras = [1, 2].map((n) => ({ id: id(`ob${n}`), clienteId: clientes[3 + n] }));
  await prisma.projeto.createMany({ data: obras.map((o, i) => ({ id: o.id, empresaId, numero: `OBR-${i + 1}`, titulo: `Obra fictícia ${i + 1}`, clienteId: o.clienteId })) });
  const veiculos = [1, 2, 3].map((n) => id(`v${n}`));
  await prisma.veiculo.createMany({ data: veiculos.map((v, i) => ({ id: v, empresaId, placa: `FIC${i}A00`, marca: "Marca", modelo: `Modelo ${i + 1}` })) });
  const produtos = ["tubo", "gas", "filtro", "capacitor", "parado", "suporte"];
  await prisma.produto.createMany({ data: produtos.map((p, i) => ({ id: id(p), empresaId, codigo: i + 1, nome: `Produto ${p}`, unidade: "un", controlaEstoque: true })) });
  await prisma.categoriaFinanceira.createMany({ data: [
    { id: id("gr"), empresaId, nome: "Receitas", grupo: true, codigo: "3.01", tipo: "RECEITA" }, { id: id("gd"), empresaId, nome: "Custos", grupo: true, codigo: "4.01", tipo: "DESPESA" },
  ] });
  await prisma.categoriaFinanceira.createMany({ data: [
    { id: id("serv"), empresaId, nome: "Serviços", grupoId: id("gr"), tipo: "RECEITA" }, { id: id("pecas"), empresaId, nome: "Peças", grupoId: id("gr"), tipo: "RECEITA" },
    { id: id("terc"), empresaId, nome: "Terceiros", grupoId: id("gd"), tipo: "DESPESA" },
  ] });

  /* ── O que cada mês grava ── */
  type Linha = Record<string, any>;
  const L = { orc: [] as Linha[], os: [] as Linha[], obraOs: [] as Linha[], at: [] as Linha[], eq: [] as Linha[], pres: [] as Linha[], pausa: [] as Linha[], aceite: [] as Linha[], desp: [] as Linha[], pagar: [] as Linha[], med: [] as Linha[], item: [] as Linha[], receber: [] as Linha[], parcela: [] as Linha[], rateio: [] as Linha[], baixa: [] as Linha[], comissao: [] as Linha[], check: [] as Linha[], hodo: [] as Linha[] };
  const mov: { produtoId: string; data: Date; tipo: string; origem: string; quantidade: number; refId: string | null; custoUnitario: number | null }[] = [];
  const km = new Map(veiculos.map((v, i) => [v, 20000 + i * 31000]));
  let n = 0, nConta = 0;
  const ocupado = new Set<string>();

  const receber = (r: { valor: number; clienteId: string; em: string; extra?: Linha; cancelada?: boolean; parcelar?: boolean; baixar?: number }) => {
    const cid = id(`cr${++nConta}`), base = { empresaId, clienteId: r.clienteId, descricao: "Receita fictícia", categoriaId: id("serv"), criadoEm: hora(r.em, "10:00") };
    // Uma em cada dez, parcelada em três: a conta vira o lançamento e as parcelas vencem nos meses seguintes
    if (r.parcelar) {
      const p = c2(r.valor / 3), partes = [p, p, c2(r.valor - 2 * p)];
      L.receber.push({ ...base, id: cid, numero: `CR-${nConta}`, valor: r.valor, status: "PARCELADO", parcelaTotal: 3, dataCompetencia: dia(r.em), dataVencimento: dia(r.em), ...r.extra });
      partes.forEach((v, i) => { const [a, m] = r.em.split("-").map(Number); const v_ = new Date(Date.UTC(a, m - 1 + i, 28));
        L.parcela.push({ ...base, id: `${cid}-p${i + 1}`, numero: `CR-${nConta}/${i + 1}`, valor: v, status: "A_RECEBER", lancamentoId: cid, parcelaNumero: i + 1, parcelaTotal: 3, dataCompetencia: dia(r.em), dataVencimento: v_, contratoId: r.extra?.contratoId ?? null }); });
      return cid;
    }
    const pagas: { v: number; em: Date }[] = [];
    if (!r.cancelada && r.baixar) {
      let falta = r.valor;
      for (let i = 0; i < r.baixar && falta > 0; i++) {
        const ultima = i === r.baixar - 1 && s.chance(0.6), v = ultima ? falta : c2(Math.min(falta, (r.valor * s.int(15, 45)) / 100));
        const em = new Date(dia(r.em).getTime() + (s.int(0, 25) + i * 28) * 86_400_000);
        if (em > dia("2026-12-29") || v <= 0) break;
        pagas.push({ v, em }); falta = c2(falta - v);
      }
    }
    const pago = c2(pagas.reduce((t, p) => t + p.v, 0));
    pagas.forEach((p) => L.baixa.push({ empresaId, contaReceberId: cid, valor: p.v, data: p.em, criadoEm: p.em }));
    if (!r.cancelada && r.valor > 50 && s.chance(0.08)) L.baixa.push({ empresaId, contaReceberId: cid, valor: 50, data: dia(r.em), criadoEm: dia(r.em), estornadoEm: dia(r.em), motivoEstorno: "Fictício" });
    L.receber.push({ ...base, id: cid, numero: `CR-${nConta}`, valor: r.valor, valorRecebido: pago, dataRecebimento: pago === r.valor ? pagas.at(-1)!.em : null,
      status: r.cancelada ? "CANCELADO" : pago === r.valor ? "RECEBIDO" : "A_RECEBER", dataCompetencia: dia(r.em), dataVencimento: dia(r.em), ...r.extra });
    // Rateada em duas categorias
    if (s.chance(0.15)) { const a = c2(r.valor / 3); L.rateio.push({ empresaId, contaReceberId: cid, categoriaId: id("serv"), valor: a, percentual: 33.33, ordem: 0 }, { empresaId, contaReceberId: cid, categoriaId: id("pecas"), valor: c2(r.valor - a), percentual: 66.67, ordem: 1 }); }
    return cid;
  };

  /** Dia e turno em que todas as pessoas estão livres */
  const turnos = [["08:00", "08:15", "12:00"], ["13:00", "13:30", "17:45"], ["19:00", "19:00", "22:30"]] as const;
  const encaixar = (mes: string, quem: string[], forcar?: { d: string; t: number }) => {
    for (let k = 0; k < 400; k++) {
      const d = forcar?.d ?? `${mes}-${String(s.int(1, mes === "2026-12" ? 28 : 28)).padStart(2, "0")}`, t = forcar?.t ?? s.int(0, 2);
      if (quem.some((q) => ocupado.has(`${q}|${d}|${t}`))) { if (forcar) break; continue; }
      quem.forEach((q) => ocupado.add(`${q}|${d}|${t}`));
      return { d, t };
    }
    return null;
  };

  for (const mes of MESES_DOIS_ANOS) {
    // As compras entram no dia 1º de cada mês (o "parado" só em janeiro de 2025, com um uso no mesmo mês)
    if (mes === MES_PARADO) continue;
    for (const p of produtos) {
      if (p === "parado" && mes !== "2025-01") continue;
      if (p === "suporte" && mes > "2025-12") continue;
      mov.push({ produtoId: id(p), data: hora(`${mes}-01`, "07:00"), tipo: "ENTRADA", origem: "ENTRADA_MANUAL", quantidade: s.int(60, 90), refId: null, custoUnitario: valor(4, 80) });
    }
    if (mes === "2025-01") mov.push({ produtoId: id("parado"), data: hora("2025-01-20", "09:00"), tipo: "SAIDA", origem: "AJUSTE", quantidade: -3, refId: null, custoUnitario: null });
    if (mes === "2025-06") mov.push({ produtoId: id("filtro"), data: hora("2025-06-30", "23:30"), tipo: "AJUSTE", origem: "INVENTARIO", quantidade: -2, refId: null, custoUnitario: null });

    // As mensalidades
    for (const c of contratos) receber({ valor: c.mensal, clienteId: c.clienteId, em: `${mes}-05`, extra: { contratoId: c.id, refAno: Number(mes.slice(0, 4)), refMes: Number(mes.slice(5)) }, baixar: s.int(0, 2) });
    // As obras: a parcela do cliente e os terceiros; o reembolso ligado à obra não é custo de novo
    for (const o of obras) if (s.chance(0.5)) {
      receber({ valor: valor(3000, 15000), clienteId: o.clienteId, em: `${mes}-12`, extra: { projetoId: o.id }, baixar: 1 });
      const t = valor(400, 3500);
      L.pagar.push({ empresaId, numero: `CP-${L.pagar.length + 1}`, fornecedor: "Terceiro Fictício", descricao: "Serviço de terceiro", valorTotal: t, saldoRestante: t, categoriaId: id("terc"), projetoId: o.id, dataCompetencia: dia(`${mes}-14`), dataVencimento: dia(`${mes}-28`), criadoEm: dia(`${mes}-14`) });
    }

    const ordens: { id: string; clienteId: string; orcamentoId: string | null; cancelada: boolean }[] = [];
    const quantas = s.int(14, 22);
    for (let i = 0; i < quantas; i++) {
      n += 1;
      const oid = id(`os${n}`);
      const tipo = s.f();
      const contrato = tipo < 0.25 ? s.um(contratos) : null, obra = !contrato && tipo < 0.38 ? s.um(obras) : null;
      const clienteId = contrato?.clienteId ?? obra?.clienteId ?? s.um(clientes);
      const daVenda = !contrato && !obra && s.chance(0.5);
      const cancelada = s.chance(0.06), reaberta = !cancelada && s.chance(0.07);
      const criado = hora(`${mes}-0${s.int(1, 9)}`, "09:00");
      let orcamentoId: string | null = null;
      if (daVenda) {
        orcamentoId = id(`orc${n}`);
        L.orc.push(orcamento({ id: orcamentoId, clienteId, criado, status: "CONVERTIDA" }));
      }
      ordens.push({ id: oid, clienteId, orcamentoId, cancelada });
      L.os.push({ id: oid, empresaId, numero: `OS-${String(n).padStart(4, "0")}`, clienteId, criadoPorId: id("uAdmin"), descricao: "Serviço fictício", contratoId: contrato?.id ?? null, orcamentoOrigemId: orcamentoId, criadoEm: criado, status: cancelada ? "CANCELADA" : reaberta ? "EM_ANDAMENTO" : "CONCLUIDA" });
      if (obra) L.obraOs.push({ empresaId, projetoId: obra.id, ordemServicoId: oid, origem: "VINCULADA" });

      const disponiveis = pessoas.filter((p) => (!p.demitido || `${mes}-28` < p.demitido) && (!p.admitido || `${mes}-01` > p.admitido)).map((p) => p.k);
      const visitas = s.int(1, 2);
      let ultimaConcluida: Date | null = null;
      for (let v = 0; v < visitas; v++) {
        const quem = [...new Set(Array.from({ length: s.um([1, 1, 2, 3]) }, () => s.um(disponiveis)))];
        const vaga = encaixar(mes, quem);
        if (!vaga) continue;
        const aid = `${oid}-a${v + 1}`, [agenda, ini, fim] = turnos[vaga.t];
        // A reaberta: a última visita voltou para Em andamento, sem a data da conclusão
        const aberta = reaberta && v === visitas - 1, morta = cancelada || s.chance(0.04);
        const concluidaEm = aberta || morta ? null : hora(vaga.d, fim);
        if (concluidaEm) ultimaConcluida = concluidaEm;
        L.at.push({ id: aid, empresaId, ordemServicoId: oid, titulo: `Visita ${v + 1}`, tecnicoId: id(quem[0]), veiculoId: s.chance(0.7) ? s.um(veiculos) : null, status: morta ? "CANCELADA" : aberta ? "EM_ANDAMENTO" : "CONCLUIDA",
          dataAgendada: hora(s.chance(0.2) ? `${vaga.d.slice(0, 8)}01` : vaga.d, agenda), iniciadaEm: morta ? null : hora(vaga.d, ini), concluidaEm, criadoEm: criado, presentesEm: quem.length > 1 && s.chance(0.5) ? hora(vaga.d, ini) : null });
        quem.slice(1).forEach((q) => L.eq.push({ atividadeId: aid, tecnicoId: id(q) }));
        if (L.at.at(-1)!.presentesEm) quem.filter((_, q) => q === 0 || s.chance(0.5)).forEach((q) => L.pres.push({ atividadeId: aid, tecnicoId: id(q) }));
        if (concluidaEm && s.chance(0.3)) { const [h] = ini.split(":"); L.pausa.push({ empresaId, atividadeId: aid, clientId: `${aid}-p`, motivo: "Almoço", inicio: hora(vaga.d, `${String(Number(h) + 1).padStart(2, "0")}:00`), fim: hora(vaga.d, `${String(Number(h) + 1).padStart(2, "0")}:${s.um(["15", "30", "45"])}`) }); }
        // Material: a saída para a OS e, às vezes, o estorno dela no mês seguinte
        for (const p of ["tubo", "gas", "filtro", "capacitor", ...(mes < "2026-01" ? ["suporte"] : [])].filter(() => s.chance(0.25))) {
          if (mov.some((m) => m.refId === oid && m.produtoId === id(p))) continue;
          const q = s.int(1, 16) / 4;
          mov.push({ produtoId: id(p), data: hora(vaga.d, ini), tipo: "SAIDA", origem: "OS", quantidade: -q, refId: oid, custoUnitario: null });
          if (cancelada || s.chance(0.08)) mov.push({ produtoId: id(p), data: new Date(hora(vaga.d, ini).getTime() + (mes === "2025-07" || mes === "2026-12" ? 0.1 : s.int(1, 20)) * 86_400_000), tipo: "SAIDA", origem: "OS", quantidade: q, refId: oid, custoUnitario: null });
        }
        // Despesa de campo: do bolso do técnico vira reembolso (uma conta a pagar); só a aprovada é custo
        if (!cancelada && s.chance(0.35)) {
          const v_ = valor(12, 260), bolso = s.chance(0.5), st = s.um(["APROVADA", "APROVADA", "APROVADA", "PENDENTE", "RECUSADA"]), did = `${aid}-d`;
          const conta = bolso && st === "APROVADA" ? id(`cprb${L.pagar.length + 1}`) : null;
          if (conta) L.pagar.push({ id: conta, empresaId, numero: `CP-${L.pagar.length + 1}`, fornecedor: "Reembolso fictício", descricao: "Reembolso ao técnico", valorTotal: v_, saldoRestante: v_, tecnicoId: id(quem[0]), reembolsoTipo: "SALARIO", projetoId: obra?.id ?? null, dataCompetencia: dia(vaga.d), dataVencimento: dia(vaga.d), criadoEm: dia(vaga.d) });
          L.desp.push({ id: did, empresaId, tecnicoId: id(quem[0]), usuarioId: id("uAdmin"), ordemServicoId: oid, atividadeId: aid, categoria: s.um(["COMBUSTIVEL", "ALIMENTACAO", "MATERIAL"]), valor: v_, data: dia(vaga.d), pagamento: bolso ? "PROPRIO" : "EMPRESA", status: st, clientId: did, contaPagarId: conta });
        }
      }
      if (ultimaConcluida && s.chance(0.6)) L.aceite.push({ empresaId, ordemServicoId: oid, token: `tk-${oid}`, situacao: "CONFIRMADO", avaliacao: s.int(1, 5), confirmadoEm: new Date((ultimaConcluida as Date).getTime() + s.int(1, 90) * 3_600_000) });
    }

    // As faturas: a venda sozinha; as outras, de uma a três OS do mesmo cliente, às vezes com ISS retido
    const faturar = (clienteId: string, itens: Linha[], cancelada: boolean, extraMed: Linha = {}) => {
      const total = c2(itens.reduce((t, i) => t + i.valorTotal, 0)), ret = s.chance(0.3) ? { iss: 5 } : null, r = ret ? calcularRetencoes(total, ret).total : 0;
      const mid = id(`md${L.med.length + 1}`), em = `${mes}-${String(s.int(10, 28)).padStart(2, "0")}`;
      L.med.push({ id: mid, empresaId, clienteId, numero: `MED-${L.med.length + 1}`, tipo: "ADICIONAL", avulsa: true, status: cancelada ? "CANCELADA" : "APROVADA", valorTotal: total, valorLiquido: total, valorRetencoes: r, tokenPublico: `t-${mid}`, criadoEm: hora(em, "10:00"), ...(ret && camposDaMedicao(ret)), ...extraMed });
      itens.forEach((i, ordem) => L.item.push({ medicaoId: mid, quantidade: 1, descricao: "Serviço", ordem, ...i }));
      receber({ valor: c2(total - r), clienteId, em, extra: { medicaoId: mid }, cancelada, parcelar: !cancelada && s.chance(0.1), baixar: s.int(0, 3) });
    };
    const soltas = new Map<string, Linha[]>();
    for (const o of ordens) {
      if (o.orcamentoId) {
        const orc = L.orc.find((x) => x.id === o.orcamentoId)!;
        // A venda cancelada: o orçamento, a fatura e a conta
        if (o.cancelada) orc.status = "CANCELADO";
        faturar(o.clienteId, [{ orcamentoId: o.orcamentoId, valorUnitario: orc.totalGeral, valorTotal: orc.totalGeral }], o.cancelada);
      } else if (!o.cancelada && s.chance(0.8)) { const v = valor(80, 2600); soltas.set(o.clienteId, [...(soltas.get(o.clienteId) ?? []), { ordemServicoId: o.id, valorUnitario: v, valorTotal: v }]); }
    }
    for (const [c, itens] of soltas) for (let i = 0; i < itens.length; i += 3) faturar(c, itens.slice(i, i + 3), false);

    // Os orçamentos que não viraram OS
    for (const status of ["RASCUNHO", "ENVIADO", "ENVIADO", "REPROVADO", "REPROVADO", "APROVADO", "CANCELADO"]) if (s.chance(0.7)) L.orc.push(orcamento({ id: id(`orcx${L.orc.length}`), clienteId: s.um(clientes), criado: hora(`${mes}-${s.int(10, 28)}`, s.um(["10:00", "23:30"])), status }));

    // O hodômetro no checklist: alguns dias do mês, sempre subindo
    for (const v of veiculos) for (const d of ["03", "11", "19", "27"]) if (s.chance(0.7)) {
      km.set(v, km.get(v)! + s.int(40, 900));
      const cid = id(`ck${L.check.length + 1}`);
      L.check.push({ id: cid, empresaId, veiculoId: v, templateId: id("modelo"), criadoEm: hora(`${mes}-${d}`, "07:30"), inativadoEm: null });
      L.hodo.push({ empresaId, veiculoId: v, checklistId: cid, dia: dia(`${mes}-${d}`), lidoEm: hora(`${mes}-${d}`, "07:30"), quilometragem: km.get(v)! });
    }
  }

  // A virada do ano: das 20h às 23h30 de 31/12/2025 (em UTC, já é 01/01/2026), com fatura do mesmo dia
  {
    const oid = id("osvirada");
    L.os.push({ id: oid, empresaId, numero: "OS-VIRADA", clienteId: clientes[8], criadoPorId: id("uAdmin"), descricao: "Plantão fictício", criadoEm: hora("2025-12-31", "18:00"), status: "CONCLUIDA" });
    L.at.push({ id: `${oid}-a1`, empresaId, ordemServicoId: oid, titulo: "Plantão", tecnicoId: id("ana"), veiculoId: veiculos[0], status: "CONCLUIDA", dataAgendada: hora("2025-12-31", "20:00"), iniciadaEm: hora("2025-12-31", "20:00"), concluidaEm: hora("2025-12-31", "23:30"), criadoEm: hora("2025-12-31", "18:00") });
    mov.push({ produtoId: id("gas"), data: hora("2025-12-31", "23:15"), tipo: "SAIDA", origem: "OS", quantidade: -1.5, refId: oid, custoUnitario: null });
    L.aceite.push({ empresaId, ordemServicoId: oid, token: `tk-${oid}`, situacao: "CONFIRMADO", avaliacao: 5, confirmadoEm: hora("2025-12-31", "23:45") });
  }

  function orcamento(o: { id: string; clienteId: string; criado: Date; status: string }): Linha {
    const servicos = valor(150, 6000), produtosV = s.chance(0.5) ? valor(50, 2500) : 0, despesas = s.chance(0.2) ? valor(20, 300) : 0;
    const resposta = new Date(o.criado.getTime() + s.int(1, 40) * 86_400_000), vendedor = id(s.um(["uVera", "uVitor"]));
    const vendido = o.status === "CONVERTIDA" || o.status === "APROVADO";
    // Todo vendedor ganha 5% dos serviços; a comissão nasce na aprovação e é liberada pelo que o cliente paga
    if (vendido) L.comissao.push({ id: `${o.id}-com`, empresaId, orcamentoId: o.id, usuarioId: vendedor, beneficiarioNome: vendedor.slice(empresaId.length + 2), papel: "VENDEDOR", itemTipo: "SERVICO", itemId: o.id, descricao: "Serviço", quantidade: 1, regraDescricao: "5% dos serviços", base: "PERCENTUAL_VENDA", baseValor: servicos, taxa: 5, valor: c2(servicos * 0.05), quando: "RECEBIMENTO", criadoEm: o.criado });
    return { id: o.id, empresaId, codigo: `ORC-${L.orc.length + 1}`, nome: "Orçamento fictício", clienteId: o.clienteId, criadoPorId: vendedor, vendedorId: vendedor, status: o.status, tokenPublico: `tok-${o.id}`, criadoEm: o.criado,
      validadeEm: dia(new Date(o.criado.getTime() + 15 * 86_400_000).toISOString().slice(0, 10)), totalServicos: servicos, totalProdutos: produtosV, totalDespesas: despesas, totalGeral: c2(servicos + produtosV + despesas),
      assinadoEm: vendido && s.chance(0.9) ? resposta : null, recusadoEm: o.status === "REPROVADO" && s.chance(0.9) ? resposta : null, dataVenda: vendido && s.chance(0.25) ? dia(o.criado.toISOString().slice(0, 10)) : null };
  }

  /* ── Grava ── */
  const p = prisma as any;
  const emLotes = async (modelo: string, linhas: Linha[]) => { for (let i = 0; i < linhas.length; i += 1000) await p[modelo].createMany({ data: linhas.slice(i, i + 1000) }); };
  await prisma.checklistTemplate.create({ data: { id: id("modelo"), empresaId, nome: "Diário" } });
  for (const [m, l] of [["orcamento", L.orc], ["ordemServico", L.os], ["projetoOs", L.obraOs], ["atividadeOs", L.at], ["atividadeTecnico", L.eq], ["atividadePresente", L.pres], ["atividadePausa", L.pausa], ["osAceite", L.aceite], ["contaPagar", L.pagar], ["despesaCampo", L.desp],
    ["medicao", L.med], ["medicaoItem", L.item], ["contaReceber", L.receber], ["contaReceber", L.parcela], ["contaReceberRateio", L.rateio], ["contaReceberRecebimento", L.baixa], ["comissao", L.comissao], ["checklistPreenchido", L.check], ["veiculoHodometro", L.hodo]] as const) await emLotes(m, l);
  // O razão do estoque, na ordem do tempo, com o saldo depois de cada movimento
  const saldo = new Map<string, number>();
  await emLotes("movimentacaoEstoque", mov.sort((a, b) => a.data.getTime() - b.data.getTime() || (a.tipo < b.tipo ? -1 : 1)).map((m, i) => {
    const depois = Math.round(((saldo.get(m.produtoId) ?? 0) + m.quantidade) * 1000) / 1000;
    saldo.set(m.produtoId, depois);
    return { ...m, id: id(`mv${String(i).padStart(6, "0")}`), empresaId, saldoApos: depois, criadoEm: m.data };
  }));
  for (const [pid, q] of saldo) await prisma.produto.update({ where: { id: pid }, data: { saldo: q } });
  return { ordens: L.os.length, atividades: L.at.length, contas: L.receber.length, orcamentos: L.orc.length, movimentos: mov.length };
}
