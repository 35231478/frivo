import { prisma } from "@/lib/prisma";
import { semDecimal } from "@/lib/decimal";
import { INCLUIR_CONTRATO } from "@/lib/contratos/ficha-server";

/**
 * Item 5 (Duplicar, como no Field): o contrato que serve de modelo para o Novo contrato. Vem o que se repete (cliente,
 * locais, itens, faturamento, prazos de atendimento, reajuste, equipe da preventiva e reserva); fica de fora o que é só do contrato
 * de origem: anexos, reajustes aplicados, histórico, ART e o vendedor (o formulário também limpa número e datas). Outra
 * empresa: null.
 */
export async function modeloParaDuplicar(empresaId: string, contratoId: string | undefined) {
  if (!contratoId) return null;
  const c = await prisma.contrato.findFirst({ where: { id: contratoId, empresaId }, include: INCLUIR_CONTRATO });
  if (!c) return null;
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { vendedor, anexos, reajustes, historicoStatus, artItens, ...resto } = c;
  // A equipe da preventiva vai junto; a inativa fica de fora (o novo contrato não poderia ser salvo com ela)
  const equipe = resto.equipePreventiva?.status === "ATIVA", tecnico = !!resto.tecnicoPreventiva?.ativo;
  // A reserva só vai com a titular: sem ela, o contrato não pode ser salvo
  const comTitular = equipe || tecnico, eqReserva = comTitular && resto.equipeReserva?.status === "ATIVA", tecReserva = comTitular && !!resto.tecnicoReserva?.ativo;
  const daPreventiva = {
    equipePreventivaId: equipe ? resto.equipePreventivaId : null, equipePreventiva: equipe ? resto.equipePreventiva : null,
    tecnicoPreventivaId: tecnico ? resto.tecnicoPreventivaId : null, tecnicoPreventiva: tecnico ? resto.tecnicoPreventiva : null,
    equipeReservaId: eqReserva ? resto.equipeReservaId : null, equipeReserva: eqReserva ? resto.equipeReserva : null,
    tecnicoReservaId: tecReserva ? resto.tecnicoReservaId : null, tecnicoReserva: tecReserva ? resto.tecnicoReserva : null,
  };
  return semDecimal({ ...resto, ...daPreventiva, anexos: [], reajustes: [], historicoStatus: [], artItens: [] });
}
