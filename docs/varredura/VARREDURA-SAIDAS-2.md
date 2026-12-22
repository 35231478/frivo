# Varredura do que sai do sistema, segunda rodada, 22/12

Continua `VARREDURA-SAIDAS.md` (SAI-01 a SAI-38). Área: envio da ART nova e admissão pelo link, até o fim, e os documentos em situação difícil.

## 0. Como foi feita

- **Base:** banco local de QA com a semente `tests/robo/seed-dificeis.ts`: PMOC com 200 equipamentos, OS com 60 fotos e sem assinatura, orçamento de 80 itens, proposta longa, nomes e endereços enormes, símbolos, orçamento vencido e link antigo.
- **Empresa:** com logo, sem logo e sem dados de contato, e com nome de 110 letras.
- **Celular:** 28 links públicos abertos em 390 px, inclusive os vencidos e os inexistentes.
- **Envio:** e-mails só no simulador, que grava em arquivo; do WhatsApp, só o link gerado foi conferido. Nada saiu para pessoa real.
- **Prints:** `docs/prints/saidas-2/`.
- **Testes:** `tests/unit/saidas-dificeis-motor.test.ts` e `tests/unit/saidas-dificeis-links.test.ts`.

- **Base do código:** a `master`, sem empilhar no #1325 (SAI-01 a SAI-38), que entra pelo Pacote E (#1358). Os arquivos de documento que as duas rodadas mudam vêm completos aqui; na junção com o Pacote E, vale a versão desta rodada em `lib/pdf/desenho.ts`, `lib/projetos/*-pdf.ts`, proposta, medição e pedido de compra.

## 1. Achados corrigidos

| Código | Onde | O que acontecia |
|---|---|---|
| SAI-39 | PDFs | Símbolos (CO₂, ⅜, Δ, Ω, ″) e acento colado do Mac sumiam do texto |
| SAI-40 | PDFs | Símbolo no nome da empresa derrubava o documento inteiro |
| SAI-41 | PDFs | Linha de tabela maior que a folha perdia o fim do texto; cabeçalho da tabela e linha de parágrafo sozinhos na folha |
| SAI-42 | Orçamento, proposta, medição, pedido, relatório mensal do contrato | Palavra longa sem espaço tirava Qtd, Unitário e Total da folha e encolhia o documento |
| SAI-43 | PMOC e relatório mensal | Uma linha por manutenção pendente (103 folhas); unidade repetida cortava o nome da sala; nome comprido cortado na assinatura |
| SAI-44 | Relatório, documentos e admissão | CEP sem formato no fim do endereço |
| SAI-45 | ART nova pelo link | Arquivo grande dava "Dados inválidos." ou "Sem conexão": o limite escrito era 10 MB e a hospedagem corta em 4,5 MB. Agora 4 MB, conferido na tela, e a foto vai reduzida |
| SAI-46 | ART nova pelo link | "ART ART 1020…", erro repetido, falta do arquivo só na segunda tentativa e "o escritório já foi avisado" mesmo sem o aviso ter saído |
| SAI-47 | Admissão pelo link | Foto do celular acima de 4,5 MB não chegava; o limite escrito era 8 MB. Agora vai reduzida, e o PDF tem limite de 3 MB |
| SAI-48 | Admissão pelo link | A pendência saía com o código ("comprovante_residencia"); o CPF errado só era avisado no fim; nomes das etapas cortados no celular |
| SAI-49 | Contrato de trabalho | Sem salário na ficha, o contrato saía com "Salário: ." e ninguém avisava o RH. Agora há o mesmo aviso da jornada (não impede a assinatura) |
| SAI-50 | Pacotes em zip (contador, documentação, admissão, notas) e PDF grande | Acima de 4,5 MB a hospedagem recusava a resposta. Agora saem em partes |
| SAI-51 | Medição e pedido de compra no celular | O total ficava escondido na rolagem; a descrição do pedido ficava espremida |
| SAI-52 | Documentos da obra | Nome comprido da empresa cortado no topo |
| SAI-53 | Link do PMOC e da ART que não abre mais | Texto cru no canto da tela, ou "Link inválido." sem dizer o que fazer |
| SAI-54 | Documentos de empresa sem CNPJ | O rótulo "CNPJ" saía sozinho; telefone sem formato na ficha de admissão |

## 2. Tamanho e tempo (servidor local de desenvolvimento)

| Documento | Folhas antes | Folhas depois | Tamanho antes | Tamanho depois | Tempo depois |
|---|---|---|---|---|---|
| PMOC, 200 equipamentos | 103 | 50 | 583 KB | 361 KB | 2 a 6 s |
| Relatório mensal do PMOC | 56 | 22 | 251 KB | 96 KB | 1 a 5 s |
| Relatório da OS, 60 fotos | 12 | 13 | - | 284 KB | 2 a 6 s |
| Orçamento, 80 itens | 2, sem os valores | 5 | - | 300 KB | 4 a 8 s |
| Proposta longa | 9, encolhida e sem Quantidade | 18 | - | 295 KB | 3 a 10 s |
| Ficha de admissão e contrato de 60 cláusulas | - | 2 e 10 | - | 6 KB e 253 KB | 2 s |

## 3. Não testado

- Tudo foi medido no servidor local. O corte de 4,5 MB é o limite publicado da hospedagem, não reproduzido aqui.
- A impressão pelo navegador da OS com 60 fotos levou 21 s no servidor local, que reduz as fotos na hora. Não foi medida em produção.
- Celular emulado (390 px), sem aparelho físico.
