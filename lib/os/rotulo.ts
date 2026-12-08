/**
 * O nome da OS nos textos: um jeito só para todas as telas, avisos e históricos.
 *
 * O número da OS segue a numeração de cada empresa: "OS-1288" (já traz o "OS") ou só "1288".
 * Quem escreve `OS ${numero}` à mão gera "OS OS-1288" (QA-17). Aqui: "OS-1288" fica como está;
 * o número puro ganha o "OS" na frente.
 */
export const rotuloDaOs = (numero: string) => (/^\s*os\b/i.test(numero) ? numero.trim() : `OS ${numero.trim()}`);
