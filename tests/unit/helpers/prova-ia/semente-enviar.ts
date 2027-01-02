/**
 * Enviar o orçamento pela conversa: os orçamentos das frases, por cima da empresa de semente-dia.ts. A academia não tem
 * e-mail no cadastro, a escola não tem orçamento, e o do restaurante já foi aprovado. Tudo fictício.
 */
import { dia, hora } from "./semente";

export async function semearEnviar(prisma: any) {
  const e1 = { empresaId: "e1" };
  const emails: [string, string | null][] = [
    ["c-hsc", "compras@santaclara.exemplo"], ["c-pao", "contato@paoquente.exemplo"], ["c-bp1", "loja@bompreco.exemplo"], ["c-bp2", "filial@bompreco.exemplo"], ["c-rest", "contato@sabor.exemplo"], ["c-acad", null],
  ];
  for (const [id, email] of emails) await prisma.cliente.update({ where: { id }, data: { email } });
  const orc = async (n: number, clienteId: string, nome: string, total: number, extra: object = {}) => {
    const id = `orc${n}`;
    await prisma.orcamento.create({ data: {
      id, ...e1, tokenPublico: `tk-${id}`, codigo: `ORC-${n}`, clienteId, criadoPorId: "u-e1", nome, tipo: "COMUM", status: "RASCUNHO", totalServicos: total, totalGeral: total, validadeEm: dia("2027-01-15"), criadoEm: hora("2026-12-09T09:00"), ...extra,
      servicos: { create: [{ id: `${id}-s`, descricao: nome, quantidade: 1, valorUnitario: total, valorTotal: total }] },
    } });
  };
  await orc(501, "c-hsc", "Troca do compressor da UTI", 4200);
  await orc(502, "c-hsc", "Higienização dos splits", 1850, { status: "ENVIADO", enviadoEm: hora("2026-12-10T14:00") });
  await orc(503, "c-pao", "Reforma da câmara fria", 7900);
  await orc(504, "c-bp1", "Instalação de dois splits", 5300);
  await orc(505, "c-bp2", "Cortina de ar da entrada", 2400);
  await orc(506, "c-rest", "Coifa e exaustão", 9700, { status: "APROVADO", enviadoEm: hora("2026-12-01T10:00") });
  await orc(507, "c-acad", "Recarga de gás", 980);
}
