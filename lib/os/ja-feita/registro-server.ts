/** OS do que já foi feito: a marca gravada na mesma transação da abertura, e a leitura dela (lib/os/ja-feita/registro). */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { formatarInstante } from "@/lib/utils";
import { ACAO_REGISTRADA_DEPOIS, momentoDoRegistro, type RegistroDepois } from "./registro";

/** O instante por extenso; 21:00 em ponto não vira "dia sem hora" */
const quando = (d: Date) => formatarInstante(d, "dd/MM/yyyy 'às' HH:mm");

export interface OsRegistrada { id: string; numero: string; atividadeId: string | null }
type Quem = { empresaId: string; usuarioId: string };

/** O registro já virou OS (dentro da transação, o número reservado volta atrás) */
export class JaRegistrada extends Error {
  constructor(readonly os: OsRegistrada, readonly deOutraPessoa: boolean) { super("OS já registrada"); }
}

/** A OS deste registro, se ele já chegou antes. `db` = a transação da abertura, depois da trava do número */
export async function osDoRegistro(db: Prisma.TransactionClient, quem: Quem, registro: Pick<RegistroDepois, "chave">): Promise<JaRegistrada | null> {
  const r = await db.osRegistroDepois.findUnique({
    where: { empresaId_chave: { empresaId: quem.empresaId, chave: registro.chave } },
    select: { usuarioId: true, ordemServico: { select: { id: true, numero: true, atividades: { select: { id: true }, orderBy: [{ criadoEm: "asc" }, { id: "asc" }], take: 1 } } } },
  });
  if (!r) return null;
  const { id, numero, atividades } = r.ordemServico;
  return new JaRegistrada({ id, numero, atividadeId: atividades[0]?.id ?? null }, r.usuarioId !== quem.usuarioId);
}

export async function gravarRegistroDepois(tx: Prisma.TransactionClient, quem: Quem, os: { id: string; feitoEm: Date }, registro: RegistroDepois) {
  const registradoEm = momentoDoRegistro(registro);
  await tx.osRegistroDepois.create({ data: { empresaId: quem.empresaId, usuarioId: quem.usuarioId, ordemServicoId: os.id, chave: registro.chave, registradoEm } });
  await tx.osHistorico.create({
    data: { ordemServicoId: os.id, usuarioId: quem.usuarioId, acao: ACAO_REGISTRADA_DEPOIS, detalhes: `Serviço de ${quando(os.feitoEm)}, registrado em ${quando(registradoEm)}.` },
  });
}

export interface MarcaRegistroDepois { quem: string | null; em: Date }

/** A marca na ficha da OS. Banco ainda sem a tabela (o código no ar antes do SQL): a OS abre sem a marca */
export async function marcaDaOs(empresaId: string, ordemServicoId: string): Promise<MarcaRegistroDepois | null> {
  const r = await prisma.osRegistroDepois.findFirst({ where: { empresaId, ordemServicoId }, select: { registradoEm: true, usuario: { select: { nome: true } } } })
    .catch((e) => { if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2021") return null; throw e; });
  return r && { quem: r.usuario?.nome ?? null, em: r.registradoEm };
}
