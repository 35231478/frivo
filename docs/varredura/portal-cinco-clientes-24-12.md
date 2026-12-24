# O portal visto por cinco clientes (24/12/2026)

Cinco clientes fictícios, cada um numa sessão inteira no navegador, em 390 e 1440, no banco local e com correio falso. Base: Pacote X.

| Cliente | O que tem | O que quer |
|---|---|---|
| Joana, pessoa física | 1 split, 1 boleto | abrir chamado e pagar |
| Rede com 12 locais | 1 responsável por local e a matriz | cada um ver só o seu |
| Hospital | PMOC, laudo do ar vencido, equipamento em atenção | estar pronto para a fiscalização |
| Academia | parcela atrasada, paga em parte e renegociada | entender o que deve |
| Padaria | nada ainda | saber o que fazer |

Passos de cada um: convite e primeiro acesso, senha esquecida, link vencido e já usado, sair e voltar, link direto sem estar dentro, chamado com foto, orçamento aprovado e recusado, relatório, nota, boleto pago e em aberto, equipamento pelo QR.

## Isolamento

18 pessoas por 317 endereços (chamados, equipamentos, fotos, laudos, PMOC, notas, boletos e PDFs dos cinco clientes e de outra empresa), mais 13 telas com e sem o local de outro cliente na URL, gravação em local e equipamento alheios, sem login e com link público inventado.

- Nenhuma pessoa abriu dado de outro cliente, de outro local ou de outra empresa.
- O que é da própria pessoa abriu; a nota recusada e a de teste não abrem, de propósito.
- Todos os campos internos foram marcados com um texto próprio. Nenhum apareceu, a não ser os que o relatório imprime por desenho (item 5 abaixo).
- O link público de um orçamento em rascunho abre com o aviso "ainda não foi enviado pela empresa". O link só existe para quem o recebeu da empresa.

## O que falhou e foi corrigido

1. **Laudo do ar vencido (hospital).** O Início dizia "Em dia" e o vencimento só aparecia no fim dos Documentos, sem botão. Agora vem primeiro em "Precisa de você", com "Pedir coleta". O equipamento em atenção deixa de aparecer duas vezes.
2. **Entrada.** A tela Entrar perdia a marca depois da senha criada, e o link vencido também. O e-mail não seguia para "Esqueci minha senha". O link direto caía no Início.
3. **Cliente novo.** As telas vazias não diziam o que aparece nelas.
4. **Faturas.** A parcela paga em parte não dizia quanto já foi pago, o boleto vencido dizia "Sem boleto" e a renegociação citava números internos.
5. **Documentos e observações.** O relatório mostrava o dia em que foi gerado, não o do serviço. As observações da OS, da atividade e do laudo saem para o cliente, e o campo não avisava.

## Decisões de negócio (não mudadas)

| # | Hoje | Recomendação |
|---|---|---|
| 1 | Contrato cancelado ou aguardando assinatura aparece nos Documentos, com o status | Mostrar só os ativos, suspensos, vencidos e encerrados |
| 2 | A validade da ART não aparece no portal | Avisar como o laudo, a partir de 30 dias antes |
| 3 | A matriz da rede vê até um item por orçamento e serviço em "Precisa de você" (19 na rede de 12 locais) | Agrupar por tipo acima de 5 |
| 4 | O nome de quem aprova o orçamento aberto pelo portal começa vazio | Preencher com o nome do contato, editável |
| 5 | A conta paga em parte continua oferecendo o boleto emitido antes, pelo valor inteiro (só registrado: boletos não foram tocados) | Avisar o escritório para trocar o boleto, e o portal oferecer só o Pix até lá |
