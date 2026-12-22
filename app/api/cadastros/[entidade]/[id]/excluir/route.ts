import { rotaExcluir } from "@/lib/cadastros/rotas";

/**
 * Excluir de vez, só sem uso, com a permissão de inativar: os cadastros `excluivel` (marcadores e classificações da OS)
 * e, pela D-09, fornecedor, centro de custo e modelo de encargos. GET = a prévia (pode excluir? onde está em uso).
 */
const rota = rotaExcluir();
export const GET = rota.GET;
export const POST = rota.POST;
