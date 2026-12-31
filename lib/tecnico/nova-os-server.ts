/**
 * NOVA OS pelo app do técnico (decisão do Edione, 22/12: o técnico cria OS e edita só as dele). A OS nasce agendada para
 * agora e com ELE como executor: quem executa, o contrato e o prazo não vêm do aparelho. O escritório completa depois.
 *
 * A busca de cliente devolve só o nome e os locais (nunca CPF, CNPJ, telefone ou e-mail) e pede 2 letras.
 */
import { z } from "zod";
import type { LocalParaBuscar } from "@/lib/locais/busca";
import { prisma } from "@/lib/prisma";
import { semAcento } from "@/lib/listagem";
import { criarPrimeiraAtividade, prepararExecucao, proximoNumeroOs } from "@/lib/os/abertura";
import { prazoAoCriar } from "@/lib/os/prazo-execucao";
import { sincronizarStatusOs } from "@/lib/os/sincronizar-status";
import { erroDoLocalDaOs } from "@/lib/os/vinculos-os";
import { MSG_DE_OUTRA_PESSOA, MSG_SEM_QUANDO, erroDoQuando, erroDoTermino, registroDepoisSchema, type RegistroDepois } from "@/lib/os/ja-feita/registro";
import { JaRegistrada, gravarRegistroDepois, osDoRegistro } from "@/lib/os/ja-feita/registro-server";

export const BUSCA_MIN = 2;
const MAX_CLIENTES = 20;
/** Toque repetido (ou resposta perdida na rede): a mesma OS, da mesma pessoa, neste intervalo, não nasce duas vezes */
const REPETIDA_MS = 2 * 60 * 1000;

export const novaOsAppSchema = z.object({
  clienteId: z.string().min(1, "Escolha o cliente."),
  unidadeId: z.string().min(1).nullish(),
  tipoOsId: z.string().min(1).nullish(),
  descricao: z.string().trim().min(5, "Descreva o serviço (mínimo 5 caracteres).").max(2000, "Descrição com no máximo 2000 caracteres."),
  /** OS do que já foi feito: a hora do serviço e o registro (a chave do envio). Sem eles, a OS é para agora */
  feitoEm: z.string().datetime({ offset: true }).optional(),
  registroDepois: registroDepoisSchema.optional(),
}).refine((d) => !d.registroDepois === !d.feitoEm, { path: ["feitoEm"], message: MSG_SEM_QUANDO });
export type NovaOsApp = z.infer<typeof novaOsAppSchema>;

export interface ClienteNovaOs { id: string; nome: string; locais: LocalParaBuscar[] }

export async function buscarClientes(empresaId: string, busca: string): Promise<ClienteNovaOs[]> {
  const q = busca.trim().slice(0, 80);
  if (q.length < BUSCA_MIN) return [];
  // O banco não ignora acento e no celular ninguém digita: "colegio" acha "Colégio" (a comparação é aqui, só com os nomes)
  const alvo = semAcento(q);
  const nomes = await prisma.cliente.findMany({ where: { empresaId, ativo: true }, select: { id: true, nome: true, nomeFantasia: true }, orderBy: [{ nome: "asc" }, { id: "asc" }] });
  const ids = nomes.filter((c) => semAcento(`${c.nomeFantasia ?? ""}\n${c.nome}`).includes(alvo)).slice(0, MAX_CLIENTES).map((c) => c.id);
  if (!ids.length) return [];
  const clientes = await prisma.cliente.findMany({
    where: { empresaId, id: { in: ids } },
    select: {
      id: true, nome: true, nomeFantasia: true,
      unidades: { where: { ativo: true }, select: { id: true, nome: true, logradouro: true, numero: true, complemento: true, bairro: true, cidade: true, estado: true, cep: true }, orderBy: [{ principal: "desc" }, { nome: "asc" }] },
    },
    orderBy: [{ nome: "asc" }, { id: "asc" }],
  });
  return clientes.map((c) => ({ id: c.id, nome: c.nomeFantasia || c.nome, locais: c.unidades }));
}

/** Os tipos de OS que ELE atende (as habilidades da ficha): os outros a abertura recusaria */
export async function tiposDoTecnico(empresaId: string, tecnicoId: string) {
  const t = await prisma.tecnico.findFirst({
    where: { id: tecnicoId, empresaId },
    select: { competencias: { where: { ativo: true, empresaId }, select: { id: true, nome: true }, orderBy: { nome: "asc" } } },
  });
  return t?.competencias ?? [];
}

type Resultado = { ok: true; os: { id: string; numero: string; atividadeId: string | null }; repetida: boolean } | { ok: false; campo: string; erro: string };

/**
 * `registro` (OS do que já foi feito): o serviço foi antes, e `agora` é a hora dele. O que identifica o envio repetido é a
 * chave do registro, não a descrição: dois serviços iguais no mesmo cliente são duas OS.
 */
export async function criarOsPeloApp(d: NovaOsApp, quem: { empresaId: string; usuarioId: string; tecnicoId: string }, agora = new Date(), registro?: RegistroDepois): Promise<Resultado> {
  const { empresaId, usuarioId, tecnicoId } = quem;
  if (registro) {
    const ja = await osDoRegistro(prisma, quem, registro);
    if (ja) return doRegistro(ja);
    const erroQuando = erroDoQuando(agora);
    if (erroQuando) return { ok: false, campo: "feitoEm", erro: erroQuando };
    const erroTermino = erroDoTermino(agora, registro.terminoEm);
    if (erroTermino) return { ok: false, campo: "terminoEm", erro: erroTermino };
  }
  if (!(await prisma.cliente.count({ where: { id: d.clienteId, empresaId, ativo: true } }))) return { ok: false, campo: "clienteId", erro: "Cliente inválido. Escolha outro." };
  const erroLocal = await erroDoLocalDaOs(empresaId, d.clienteId, d.unidadeId);
  if (erroLocal) return { ok: false, campo: "unidadeId", erro: erroLocal };
  const prep = await prepararExecucao(empresaId, { tipoOsId: d.tipoOsId || null, dataAgendada: agora.toISOString(), tecnicoIds: [tecnicoId], responsavelId: tecnicoId, ...(registro && { avisarTecnicos: false }) });
  if ("erro" in prep) return { ok: false, campo: "tipoOsId", erro: prep.erro };

  const r = await prisma.$transaction(async (tx) => {
    // A numeração trava a empresa: dois toques juntos passam por aqui um de cada vez, e o segundo já vê a OS do primeiro
    const numero = await proximoNumeroOs(tx, empresaId);
    const ja = registro && await osDoRegistro(tx, quem, registro);
    if (ja) throw ja;
    const igual = !registro && await tx.ordemServico.findFirst({
      where: { empresaId, criadoPorId: usuarioId, clienteId: d.clienteId, unidadeId: d.unidadeId || null, descricao: d.descricao, criadoEm: { gte: new Date(Date.now() - REPETIDA_MS) } },
      select: { id: true, numero: true, atividades: { select: { id: true }, take: 1 } },
    });
    if (igual) throw new OsRepetida({ id: igual.id, numero: igual.numero, atividadeId: igual.atividades[0]?.id ?? null });
    const criada = await tx.ordemServico.create({
      data: {
        empresaId, numero, clienteId: d.clienteId, unidadeId: d.unidadeId || null, responsavelId: usuarioId, criadoPorId: usuarioId,
        status: "ABERTA", descricao: d.descricao, tipoOsId: prep.execucao.tipoOsId,
        prazoExecucao: prazoAoCriar({ digitado: null, dataAgendada: prep.execucao.dataAgendada, diasDoTipo: prep.execucao.prazoExecucaoDias }),
      },
      select: { id: true, numero: true },
    });
    const atividadeId = await criarPrimeiraAtividade(tx, empresaId, criada.id, { ...prep.execucao, tecnicos: { ...prep.execucao.tecnicos, autor: tecnicoId } }, registro && { feito: { inicio: agora, fim: new Date(registro.terminoEm) } });
    await tx.osHistorico.create({ data: { ordemServicoId: criada.id, usuarioId, acao: "OS criada", detalhes: `${numero} criada pelo app do colaborador.` } });
    if (registro) await gravarRegistroDepois(tx, { empresaId, usuarioId }, { id: criada.id, feitoEm: agora }, registro);
    return { ...criada, atividadeId };
  }).catch((e) => {
    // A transação volta atrás: o número reservado não fica com buraco
    if (e instanceof OsRepetida || e instanceof JaRegistrada) return e;
    throw e;
  });
  if (r instanceof JaRegistrada) return doRegistro(r);
  if (r instanceof OsRepetida) return { ok: true, os: r.os, repetida: true };
  await sincronizarStatusOs(r.id, empresaId, usuarioId);
  return { ok: true, os: r, repetida: false };
}

const doRegistro = (j: JaRegistrada): Resultado => (j.deOutraPessoa ? { ok: false, campo: "", erro: MSG_DE_OUTRA_PESSOA } : { ok: true, os: j.os, repetida: true });

class OsRepetida extends Error {
  constructor(readonly os: { id: string; numero: string; atividadeId: string | null }) { super("OS repetida"); }
}
