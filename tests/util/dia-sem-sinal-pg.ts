/**
 * O DIA SEM SINAL, de ponta a ponta: o motor de verdade do app (fila no IndexedDB simulado), as rotas de verdade do
 * servidor e um PostgreSQL descartável. O relógio anda junto com o dia (só o Date é simulado), e a rede obedece ao teste:
 * sem sinal, resposta que se perde no caminho, envio repetido. Tudo fictício.
 *
 * No arquivo de teste (o vitest só iça o mock escrito lá):
 *   const sessao = vi.hoisted(() => ({ atual: null as any }));
 *   vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { NextRequest } from "next/server";
import { vi } from "vitest";
import { PRESETS, permissoesTotais } from "@/lib/permissoes";
import { bancoDeTeste } from "./modulos-pg";

const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
export const FOTO = `data:image/png;base64,${PNG}`;
export const ASSINATURA = `data:image/png;base64,${"iVBORw0KGgo".padEnd(400, "A")}`;
export const VISITAS = 8;

type Sessao = { atual: any };
type Op = Record<string, any>;
/** O que a rede faz com o próximo envio da fila: entrega, perde antes de chegar, ou aplica e perde a resposta */
export type Rede = "boa" | "sem-sinal" | "resposta-perdida";

export function diaSemSinal(prefixo: string, sessao: Sessao) {
  const banco = bancoDeTeste(prefixo);
  /** 07:00 de hoje em Brasília */
  const sete = Date.parse(`${new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10)}T07:00:00-03:00`);
  const d = {
    get prisma(): any { return banco.prisma; },
    sete,
    /** Anda o relógio do dia: d.hora(8, 30) */
    hora(h: number, min = 0, dias = 0) { vi.setSystemTime(sete + ((h - 7) * 60 + min + dias * 1440) * 60_000); return new Date(); },
    passar(min: number) { vi.setSystemTime(Date.now() + min * 60_000); return new Date(); },

    async subir() {
      vi.useFakeTimers({ toFake: ["Date"] });
      d.hora(6, 30);
      const prisma = await banco.subir();
      await prisma.empresa.create({ data: { id: "e1", nome: "Empresa Fictícia", cnpj: "12.345.678/0001-90", email: "e@ficticio.test" } });
      await prisma.usuario.createMany({ data: [
        { id: "uE", empresaId: "e1", nome: "Carla Escritório", email: "c@ficticio.test", senha: "x", role: "ADMIN" },
        { id: "uT", empresaId: "e1", nome: "Técnico Um", email: "t1@ficticio.test", senha: "x", role: "TECNICO" },
        { id: "uT2", empresaId: "e1", nome: "Técnico Dois", email: "t2@ficticio.test", senha: "x", role: "TECNICO" },
      ] });
      await prisma.tecnico.createMany({ data: [
        { id: "t1", empresaId: "e1", nome: "Técnico Um", cpf: "1", telefone: "1", email: "t1@ficticio.test" },
        { id: "t2", empresaId: "e1", nome: "Técnico Dois", cpf: "2", telefone: "2", email: "t2@ficticio.test" },
      ] });
      await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Cliente Fictício", cpfCnpj: "1" } });
      await prisma.tipoEquipamentoCustom.create({ data: { id: "te1", empresaId: "e1", nome: "Split Hi-Wall", chaveEnum: "AR_CONDICIONADO_SPLIT" } });
      await prisma.tipoOs.create({ data: { id: "to1", empresaId: "e1", nome: "Preventiva", cor: "#0a7", colaboradoresCompetentes: { connect: [{ id: "t1" }, { id: "t2" }] } } });
      await prisma.configuracao.create({ data: { empresaId: "e1", appCadastrarEquipamento: true } });
      const item = { empresaId: "e1", tipoEquipamentoId: "te1" };
      await prisma.checklistTipoItem.createMany({ data: [
        { ...item, id: "filtro", texto: "Limpeza dos filtros", ordem: 1 },
        { ...item, id: "dreno", texto: "Dreno desobstruído", ordem: 2, pedirFoto: true },
        { ...item, id: "serpentina", texto: "Serpentina limpa", ordem: 3 },
        { ...item, id: "insuflamento", texto: "Temperatura de insuflamento", ordem: 4, tipoResposta: "MEDICAO", unidade: "°C", valorMin: 8, valorMax: 16 },
      ] });
      await prisma.produto.create({ data: { id: "p1", empresaId: "e1", nome: "Filtro G4", unidade: "un" } });
      for (let n = 1; n <= VISITAS; n++) {
        await prisma.unidade.create({ data: { id: `un${n}`, empresaId: "e1", clienteId: "c1", nome: `Loja ${n}` } });
        await prisma.equipamento.createMany({ data: ["A", "B"].map((s) => ({ id: `eq${n}${s}`, empresaId: "e1", unidadeId: `un${n}`, nome: `Sala ${n}${s}`, tipo: "AR_CONDICIONADO_SPLIT", tipoEquipamentoId: "te1", marca: "Marca", modelo: "M1" })) });
        await prisma.ordemServico.create({ data: { id: `os${n}`, empresaId: "e1", numero: `OS-000${n}`, clienteId: "c1", unidadeId: `un${n}`, criadoPorId: "uE", descricao: "Preventiva" } });
        await prisma.atividadeOs.create({ data: {
          id: `a${n}`, empresaId: "e1", ordemServicoId: `os${n}`, titulo: `Visita ${n}`, tipoOsId: "to1", tecnicoId: "t1", status: "AGENDADA",
          dataAgendada: new Date(sete + (60 + (n - 1) * 70) * 60_000), duracaoMin: 60,
          equipamentos: { create: [{ equipamentoId: `eq${n}A` }, { equipamentoId: `eq${n}B` }] },
        } });
      }
      return prisma;
    },
    async descer() { vi.useRealTimers(); await banco.descer(); },

    entrar(quem: "escritorio" | "t1" | "t2") {
      const p = quem === "escritorio" ? { id: "uE", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null }
        : quem === "t1" ? { id: "uT", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId: "t1" } : { id: "uT2", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId: "t2" };
      sessao.atual = { user: { ...p, name: p.id, email: `${p.id}@ficticio.test`, empresaId: "e1" } };
    },
    /** Uma rota de verdade, como o escritório a chama: d.escritorio("PUT", "ordens/[id]", { id: "os1" }, { status: "CANCELADA" }) */
    async escritorio(metodo: string, rota: string, params: Record<string, string>, corpo?: unknown) {
      const antes = sessao.atual;
      d.entrar("escritorio");
      try {
        const r = await chamar(rota, metodo, params, corpo);
        const json = await r.json().catch(() => null);
        if (r.status >= 300) throw new Error(`escritório ${metodo} ${rota}: ${r.status} ${JSON.stringify(json)}`);
        return json;
      } finally { sessao.atual = antes; }
    },

    /** O celular de um técnico: o motor do app sobre um banco do aparelho que sobrevive a fechar o app */
    async celular(quem: "t1" | "t2" = "t1") {
      const fabrica = new IDBFactory();
      const c = {
        rede: "boa" as Rede,
        /** O que a rede faz em cada envio, na ordem; acabou a lista, vale `rede` */
        roteiro: [] as Rede[],
        envios: 0,
        motor: null as any, banco: null as any,
        async abrir() {
          const [{ BancoTecnico }, { MotorSync }] = await Promise.all([import("@/lib/tecnico/offline/banco"), import("@/lib/tecnico/offline/motor")]);
          (globalThis as any).indexedDB = fabrica;
          c.banco = await BancoTecnico.abrir(quem);
          c.motor = new MotorSync(c.banco, { fetch: c.fetch as typeof fetch, online: () => c.rede !== "sem-sinal", agora: () => Date.now() });
        },
        /** O app fechado (ou a bateria acabou): a memória se foi; só fica o que está gravado no aparelho */
        async fechar() { c.motor.parar?.(); await c.motor.aguardar().catch(() => {}); c.banco.fechar?.(); },
        async fetch(url: string, init: RequestInit = {}) {
          const envio = url === "/api/tecnico/sync";
          const rede = envio && c.roteiro.length ? c.roteiro.shift()! : c.rede;
          if (rede === "sem-sinal") throw new TypeError("Failed to fetch");
          const antes = sessao.atual;
          d.entrar(quem);
          try {
            const id = /^\/api\/tecnico\/atividades\/([^/?]+)/.exec(url)?.[1];
            if (!envio && !id) return new Response("{}", { status: 404 });
            if (envio) c.envios++;
            const r = envio ? await chamar("tecnico/sync", "POST", {}, JSON.parse(String(init.body)), init.headers)
              : await chamar("tecnico/atividades/[atividadeId]", "GET", { atividadeId: id! });
            if (rede === "resposta-perdida") throw new TypeError("Failed to fetch");
            return r;
          } finally { sessao.atual = antes; }
        },
        /** Grava na fila (a tela do app faz assim) no minuto em que o relógio está */
        gravar: (...ops: Op[]) => c.motor.registrar(ops as any),
        /** Sobe tudo o que der; a espera depois de uma falha não conta aqui */
        async subir(vezes = 12) { for (let i = 0; i < vezes; i++) { await c.motor.sincronizar(true); await c.motor.aguardar(); if (!(await c.fila()).length) break; } },
        /** O que ainda não subiu */
        fila: async (): Promise<any[]> => (await c.banco.fila()).filter((o: any) => o.estado !== "enviada"),
        /** Como a Sincronização do Perfil mostra: o tipo e o motivo de cada recusada */
        recusadas: async (): Promise<string[]> => (await c.fila()).filter((o) => o.estado === "erro").map((o) => `${o.atividadeId} ${o.tipo}: ${o.erro}`),
      };
      await c.abrir();
      return c;
    },

    /**
     * Uma visita inteira, minuto a minuto, a partir da hora em que o relógio está: chegada, início, dois equipamentos
     * (fotos, checklist, medição, situação), uma pausa, material, foto da OS, conclusão e assinatura. Devolve a hora de
     * cada toque.
     */
    async visita(c: { gravar: (...ops: Op[]) => Promise<any> }, n: number, o: { novo?: string; concluir?: boolean } = {}) {
      const atividadeId = `a${n}`, horas: Record<string, Date> = {};
      const fazer = async (nome: string, ...ops: Op[]) => { d.passar(2); horas[nome] = new Date(); await c.gravar(...ops.map((op) => ({ atividadeId, ...op }))); };
      await fazer("chegada", { tipo: "avisoCliente", dados: { evento: "CHEGOU" } });
      await fazer("inicio", { tipo: "iniciar" });
      if (o.novo) await fazer("cadastro", { tipo: "cadastrarEquipamento", dados: { id: o.novo, tipo: "AR_CONDICIONADO_SPLIT", marca: "Marca Nova", modelo: "N9", numeroSerie: `FIC-${n}`, ambiente: "Estoque" } });
      for (const equipamentoId of [`eq${n}A`, `eq${n}B`, ...(o.novo ? [o.novo] : [])]) {
        const k = equipamentoId === o.novo ? "novo" : equipamentoId.slice(-1);
        const foto = (i: string, dados: Op) => ({ tipo: "foto", equipamentoId, dados: { dataUrl: FOTO, clientId: `foto-${n}-${k}-${i}`, ...dados } });
        await fazer(`antes${k}`, foto("antes1", { momento: "ANTES" }), foto("antes2", { momento: "ANTES" }));
        await fazer(`item${k}`, { tipo: "resposta", equipamentoId, itemId: "filtro", dados: { status: "ATENCAO", observacao: "Filtro gasto" } }, foto("filtro", { itemId: "filtro" }));
        // Num equipamento, "Tudo normal"; no outro, item por item
        const ok = (itemId: string) => ({ tipo: "resposta", equipamentoId, itemId, dados: { status: "OK" } });
        await fazer(`tudoOk${k}`, ...(k === "B" ? [ok("dreno"), ok("serpentina")] : [{ tipo: "tudoOk", equipamentoId }]), foto("dreno", { itemId: "dreno" }));
        await fazer(`medicao${k}`, { tipo: "resposta", equipamentoId, itemId: "insuflamento", dados: { valor: 12.5, unidade: "°C" } });
        await fazer(`situacao${k}`, { tipo: "situacaoEquipamento", equipamentoId, dados: { situacao: "FUNCIONANDO", antes: { situacao: null, necessidade: null } } });
        await fazer(`depois${k}`, foto("depois1", { momento: "DEPOIS" }));
      }
      await fazer("pausa", { tipo: "pausar", dados: { clientId: `pausa-${n}-00000000`, motivoId: null, motivo: "Almoço", impedimento: false } });
      await fazer("retomada", { tipo: "retomar", dados: { pausaClientId: `pausa-${n}-00000000` } });
      await fazer("material", { tipo: "material", dados: { clientId: `material-${n}`, produtoId: "p1", quantidade: 2, equipamentoId: `eq${n}A` } });
      await fazer("fotoOs", { tipo: "fotoOs", dados: { dataUrl: FOTO, equipamentoId: null, clientId: `fotoos-${n}` } });
      if (o.concluir !== false) {
        await fazer("conclusao", { tipo: "concluir", dados: { resumo: `Visita ${n} feita` } });
        await fazer("assinatura", { tipo: "aceite", dados: { nome: "Cliente Fictício", assinatura: ASSINATURA } });
      }
      return horas;
    },

    /** Tudo o que o servidor guardou de uma visita */
    async noBanco(n: number) {
      const p = banco.prisma, atividadeId = `a${n}`;
      const [atividade, vinculos, respostas, fotos, fotosOs, materiais, pausas, avisos, aceite, historico] = await Promise.all([
        p.atividadeOs.findUnique({ where: { id: atividadeId } }),
        p.atividadeEquipamento.findMany({ where: { atividadeId }, orderBy: { equipamentoId: "asc" } }),
        p.checklistResposta.findMany({ where: { atividadeId }, orderBy: [{ equipamentoId: "asc" }, { itemId: "asc" }] }),
        p.fotoAtendimento.findMany({ where: { atividadeId }, orderBy: { clientId: "asc" } }),
        p.osAnexo.findMany({ where: { atividadeId }, orderBy: { clientId: "asc" } }),
        p.atividadeMaterial.findMany({ where: { atividadeId, removidoEm: null } }),
        p.atividadePausa.findMany({ where: { atividadeId } }),
        p.atividadeAviso.findMany({ where: { atividadeId } }),
        p.osAceite.findMany({ where: { ordemServicoId: `os${n}` } }),
        p.osHistorico.findMany({ where: { ordemServicoId: `os${n}` }, orderBy: { criadoEm: "asc" }, include: { usuario: { select: { nome: true } } } }),
      ]);
      return { atividade, vinculos, respostas, fotos, fotosOs, materiais, pausas, avisos, aceite, historico };
    },
  };
  return d;
}

async function chamar(rota: string, metodo: string, params: Record<string, string>, corpo?: unknown, headers?: HeadersInit): Promise<Response> {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  return (mod as any)[metodo](new NextRequest("http://localhost/api/x", { method: metodo, headers, ...(corpo !== undefined && { body: JSON.stringify(corpo) }) }), { params: Promise.resolve(params) });
}
