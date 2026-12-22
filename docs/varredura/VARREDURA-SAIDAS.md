# Varredura do que sai do sistema, 22/12

Área: o que o cliente final, o fornecedor e o contador recebem. PDFs, impressão, planilhas e CSV, e-mails, mensagens de WhatsApp, avisos internos, links públicos, portal do cliente e rotinas automáticas.

## 0. Como foi feita

- **Base:** banco local de QA com a empresa demo e a semente `tests/robo/seed-documentos.ts`. Cada documento em três versões: pouco dado, muito dado (50 itens, 80 fotos, texto longo, nome com acento) e campo faltando.
- **Envio:** nada saiu de verdade. Os e-mails foram para um Resend simulado, que só grava em arquivo; os endereços são fictícios.
- **Rotinas:** cada uma chamada três vezes ao mesmo tempo e mais uma em seguida, para achar envio repetido.
- **Prints:** pares antes e depois em `docs/prints/saidas/`.
- **Testes:** `tests/unit/saida-documentos.test.ts`, `saida-emails.test.ts` e `saida-planilhas.test.ts`; os de banco em `arts-pg.test.ts` e `a34-ocorrencias-pg.test.ts`.

## 1. Achados corrigidos

### Documentos e impressão

| Código | Onde | O que acontecia |
|---|---|---|
| SAI-01 | Recibo | Mostrava o valor da conta, não o recebido: juros, multa, desconto e pagamentos em partes não apareciam |
| SAI-02 | Fatura | Com retenção na fonte, não dizia quanto o cliente paga |
| SAI-03 | Pedido de compra | Rótulo sem valor e "Avulso" no papel do fornecedor |
| SAI-04 | Orçamento | O unitário era recalculado pelo total arredondado e não batia com o digitado; "CPF" sem número |
| SAI-05 | Proposta | Capa e seções vazias; o perfil de faturamento, que é interno, aparecia para o cliente |
| SAI-06 | Relatório da OS | Campo vazio, sala repetida e legenda da foto cortada |
| SAI-07 | PMOC, prazos e relação de contas | Endereço incompleto, colunas cortadas e "ART ART" |
| SAI-08 | Documentos da obra | CNPJ e telefone sem pontuação, endereço incompleto, valor partido em duas linhas |
| SAI-09 | Impressos do financeiro | Sem margem e sem o número da página; texto das baixas cortado; folha em branco |
| SAI-10 | Etiquetas de QR | O tamanho escolhido era ignorado para caber a quantidade |
| SAI-11 | PDFs da admissão, documento gerado e DANFE | O nome longo passava por cima do título; seção sozinha no fim da folha; ICMS partido |
| SAI-12 | Relatório mensal do contrato | Contava as preventivas do PMOC como chamados: "3 de 3 prazos" ao lado de "Nenhum chamado" |
| SAI-13 | Orçamento, medição e relatório impressos direto pelo navegador | Os botões de aprovar iam para o papel, com uma folha a mais |

### Planilhas

| Código | Onde | O que acontecia |
|---|---|---|
| SAI-14 | Receber, pagar, extrato, competência e fluxo de caixa | Valor sem centavos ("150") ou com resto de conta; CNPJ sem pontuação; a parcela 1/12 virava data no Excel |
| SAI-15 | Exportar das ações em massa | Código interno no lugar do rótulo |
| SAI-16 | Inadimplentes e DRE | Nome que começa com "=" virava fórmula |

### E-mails, avisos e WhatsApp

| Código | Onde | O que acontecia |
|---|---|---|
| SAI-17 | Lembrete de orçamento | Dizia "vencido" no próprio dia da validade; rodadas simultâneas mandavam o mesmo e-mail três vezes |
| SAI-18 | Confirmação de pagamento | Valor da conta, sem os juros e a multa pagos |
| SAI-19 | Renovação da ART | Assunto com `Casa &amp; Estilo`; duas rodadas simultâneas mandavam dois e-mails |
| SAI-20 | Resumo diário de pendências técnicas | Saía de novo a cada rodada do mesmo dia |
| SAI-21 | Recusa do pedido de compra | O motivo com "&" aparecia como `&amp;` |
| SAI-22 | Rodapé dos e-mails | Endereço sem número e bairro, telefone sem pontuação; o aviso da admissão saía sem o cabeçalho da empresa |
| SAI-23 | Link da OS e comentário da OS | O link levava ao portal um cliente que não tem acesso a ele |
| SAI-24 | Aviso de seguro e revisão do veículo | Abria uma tela que não existe |

### Links públicos

| Código | Onde | O que acontecia |
|---|---|---|
| SAI-25 | Links da obra e link curto inválidos | Caíam na página de erro do sistema, sem dizer o que houve |
| SAI-26 | Orçamento, medição, documentação, admissão e ART | O topo era do Frivo, não da empresa |
| SAI-27 | Medição e relatório | O cliente via os botões "Enviar por e-mail" e "WhatsApp", que são do escritório |

## 2. Conferido, sem defeito

- Link vencido (180 dias), validade passada, orçamento aprovado e recusado: cada um abre com o aviso e sem o botão de aprovar.
- Logo muito largo e muito alto: não deforma no orçamento, na proposta e no pedido de compra.
- Todos os modelos de e-mail, com as variáveis cheias e vazias: nenhuma aparece crua.
- Régua de cobrança e lembrete do pedido de compra: não repetem, nem com rodadas simultâneas.
- Portal do cliente: 13 telas a 390 px, sem estourar a largura.

## 3. Anotado, sem corrigir

- Exportar OS e orçamentos corta em 5.000 linhas, e receber e pagar em 20.000, sem avisar.
- A tela da competência ainda mostra "Cond. pagto" (a planilha já sai por extenso).
- O e-mail do boleto mostra "—" quando não há linha digitável. A emissão de boleto não foi tocada.
- Os links da obra, da ART e do boleto não têm a validade de 180 dias dos outros.
- Restam textos com "você" em e-mails da obra e da admissão; são da frente de linguagem.
- As fotos gerais da OS não entram no relatório do cliente. Parece regra; falta confirmar.

## 4. Segunda rodada: WhatsApp, portal no celular e logo

As mensagens foram lidas uma a uma, com e sem dados; o link foi montado, nada foi enviado. O portal foi aberto em 390 px de largura. A logo foi testada branca transparente, colorida transparente, pesada (1,3 MB) e ausente.

| Código | Onde | O que acontecia |
|---|---|---|
| SAI-28 | PDFs do PMOC, relatório mensal, obra e relatórios financeiros | Logo acima de 600 KB ou em WEBP sumia sem aviso, embora o cadastro aceite até 2 MB e WEBP |
| SAI-29 | Logo branca com fundo transparente | Invisível no papel e no portal. Agora ganha fundo escuro no envio, com aviso. A já cadastrada só muda se for enviada de novo |
| SAI-30 | Convite do contador e contato sem telefone | O WhatsApp abria em `wa.me/55`, número que não existe; o 0 antes do DDD também quebrava o link |
| SAI-31 | Fatura avulsa pelo WhatsApp e e-mail | A mensagem dizia "medição para avaliação e aprovação" |
| SAI-32 | Aviso de etapa do prazo ao cliente | Levava o link interno da OS, que pede login do escritório |
| SAI-33 | Mensagens do boleto e do pedido ao comprador | O boleto não dizia quem cobra; o pedido trazia "Prazo: —" e quantidade com ponto |
| SAI-34 | Portal, pagamentos | O valor pago era o da conta, sem os juros, a multa e o desconto |
| SAI-35 | Portal no celular | Descrição do pagamento e registro do responsável cortados; "—" sozinho no pedido de compra |
| SAI-36 | Portal, relatório, link e e-mail da ART | "ART ART-1020039" quando o número foi digitado com o prefixo |
| SAI-37 | Link de renovação da ART | Saía sem o logo da empresa, e a confirmação dizia "Obrigado!" |
| SAI-38 | Link da documentação da equipe, no celular | Nome comprido cortado: 50 arquivos com o mesmo começo ficavam iguais; "ASO · ASO" repetido |

Testes: `tests/unit/saida-mensagens-e-logo.test.ts` e `tests/unit/saida-aviso-etapa.test.ts`. Prints: `portal-celular.png`, `logo-branca-e-pesada.png` e `links-validos.png`, em `docs/prints/saidas/`.

## 5. Não testado

- WhatsApp pela API da Meta: só o texto e o endereço do link foram conferidos.
- Links de ART, boleto, admissão e documentação: abertos com dado de teste, sem percorrer o envio da ART nova nem as etapas da admissão.
- Logo que já está cadastrada não é alterada; só a enviada a partir de agora.
- As rotinas de contratos, orçamentos a fazer e push não tinham nada a enviar na base local.
