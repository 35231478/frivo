/**
 * O LOGO DO CLIENTE NAS LISTAS. O logo é gravado como texto (data URL de até 2 MB). Uma lista de 50 linhas levava 50
 * imagens inteiras dentro da página, mesmo com o mesmo cliente em várias linhas. Aqui a linha leva só o endereço da
 * imagem (/api/clientes/[id]/logo, com a data da mudança), como a lista de Clientes já fazia: o navegador baixa a que
 * aparece, uma vez, e guarda.
 *
 * Quem não vê o cadastro de clientes não passa naquele endereço (403): para essa pessoa, e para o formato que o endereço
 * não serve, a imagem continua indo dentro da página. Nada some da tela e nenhuma permissão muda.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { pode, type Permissoes } from "@/lib/permissoes";
import { podeVerClientes, podeVerFornecedores } from "@/lib/clientes/perfis";

export interface QuemVeOLogo { permissoes?: Permissoes | null; role?: string | null }

/** Os formatos que a rota do logo responde (lib/desempenho/premiacoes-server › bytesDaImagem) */
const SERVIDO_PELA_ROTA = {
  OR: ["jpeg", "png", "webp", "gif"].map((t) => ({ logo: { startsWith: `data:image/${t};base64,` } })),
} satisfies Prisma.ClienteWhereInput;

/** Cliente → o que pôr no `src` do logo; quem não tem logo fica de fora */
export async function logosDaLista(empresaId: string, clienteIds: (string | null | undefined)[], quem?: QuemVeOLogo | null): Promise<Map<string, string>> {
  const ids = [...new Set(clienteIds.filter((x): x is string => !!x))];
  if (!ids.length) return new Map();
  const p = (m: Parameters<typeof pode>[1], a: Parameters<typeof pode>[2]) => !!quem && pode(quem.permissoes, m, a, quem.role ?? undefined);
  const peloEndereco = podeVerClientes(p) || podeVerFornecedores(p);
  const daPagina = { empresaId, id: { in: ids } };
  const [comEndereco, embutidos] = await Promise.all([
    peloEndereco ? prisma.cliente.findMany({ where: { ...daPagina, ...SERVIDO_PELA_ROTA }, select: { id: true, atualizadoEm: true } }) : [],
    prisma.cliente.findMany({ where: { ...daPagina, logo: { not: null }, ...(peloEndereco && { NOT: SERVIDO_PELA_ROTA }) }, select: { id: true, logo: true } }),
  ]);
  return new Map([
    ...comEndereco.map((c) => [c.id, `/api/clientes/${c.id}/logo?v=${c.atualizadoEm.getTime()}`] as const),
    ...embutidos.map((c) => [c.id, c.logo!] as const),
  ]);
}

/** O nome e o logo dos clientes de uma lista, numa rodada só */
export async function clientesComLogo(empresaId: string, ids: string[], quem?: QuemVeOLogo | null) {
  const [clientes, logos] = await Promise.all([
    prisma.cliente.findMany({ where: { empresaId, id: { in: ids } }, select: { id: true, nome: true, nomeFantasia: true } }), logosDaLista(empresaId, ids, quem),
  ]);
  return clientes.map((c) => ({ ...c, logo: logos.get(c.id) ?? null }));
}
