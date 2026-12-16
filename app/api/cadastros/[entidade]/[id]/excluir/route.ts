import { rotaExcluir } from "@/lib/cadastros/rotas";

/** Excluir de vez: só os cadastros `excluivel` (marcadores e classificações da OS) e só sem uso. Exige a permissão de inativar. */
export const POST = rotaExcluir().POST;
