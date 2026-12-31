/** Contrato fictício comprido (cláusulas, anexos e lista de anexos no fim), para medir a leitura por partes e o PDF */
const FRASE = "O colaborador cumpre as normas internas de segurança, qualidade e conduta, zela pelos equipamentos recebidos e comunica à empresa qualquer ocorrência no atendimento. ";

export function contratoComprido(caracteres = 33_000): string {
  const partes = ["CONTRATO INDIVIDUAL DE TRABALHO\n\n{{empresa}} ({{razaoSocial}}), CNPJ {{empresaCnpj}}, e {{nome}}, CPF {{cpf}}, firmam o presente contrato.\n"];
  const temas = ["DO OBJETO", "DA FUNÇÃO", "DA JORNADA", "DA REMUNERAÇÃO", "DOS EQUIPAMENTOS", "DO SIGILO", "DOS DADOS PESSOAIS", "DO VEÍCULO", "DAS VIAGENS", "DO UNIFORME", "DOS DESCONTOS", "DA RESCISÃO"];
  const corpo = Math.max(1, Math.floor((caracteres / 14 - 60) / FRASE.length));
  temas.forEach((t, i) => partes.push(`\nCLÁUSULA ${i + 1}ª - ${t}\n${FRASE.repeat(Math.ceil(corpo / 2)).trim()}\n\n§ 1º ${FRASE.repeat(Math.floor(corpo / 2) + 1).trim()} Vale o disposto na cláusula 2ª deste contrato.\n`));
  partes.push(`\nANEXO I - TERMO DE RESPONSABILIDADE\n${FRASE.repeat(corpo).trim()}\n`, `\nANEXO II - POLÍTICA DE USO DO CELULAR\n${FRASE.repeat(corpo).trim()}\n\n{{cidade}}, {{data}}.\n`);
  return partes.join("");
}

/** Um PNG de verdade, pequeno (1×1): serve de foto e de desenho */
export const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
