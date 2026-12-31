# Portal: três clientes, da entrada ao acesso retirado (30/12)

Banco local, nomes e valores fictícios, e-mail e cobrança simulados, 390 e 1440 px. Quem usou: a síndica de um condomínio, a compradora de um órgão público e o gerente de uma rede com 12 locais.

Caminho de cada pessoa: convite e senha, chamado com foto, visita, relatório, PMOC, laudo e nota, boleto e Pix simulados, orçamento aprovado, acesso de outra pessoa a um local só e acesso retirado.

## Resultado

- Todas as etapas terminaram sem ajuda nas duas larguras. PDFs e XML baixaram.
- Isolamento: 1.217 tentativas de abrir dado de outro local, cliente ou empresa pelo endereço. Nenhuma passou.
- Acesso retirado: a sessão aberta caiu na hora e a senha antiga não entrou.

## Corrigido, um PR por assunto

1. **Visita.** O chamado dizia o dia e a hora, o Início dizia "Aguardando agendamento" e a Agenda não listava a visita. A previsão da OS não muda quando a visita é marcada ou remarcada dentro da OS. O portal inteiro passou a ler o dia da agenda. Os avisos ao cliente levam o número do chamado.
2. **Rede no celular.** A lista de equipamentos repetia "Cassete salão" 12 vezes, sem o nome do local.
3. **Pessoas e Minha conta.** O aviso "Escolha ao menos um local." continuava depois de marcar o local. O Usuário de local via chaves de avisos de cobrança, que não recebe.
4. **Textos.** Código do orçamento no nome do serviço, "especialista em" na Última visita, "Movimentação do contrato" na fatura e laudo vencido sem cor no cartão PMOC.

## Decisões de negócio (não mudadas)

| # | Hoje | Recomendação |
|---|---|---|
| 1 | O cliente não recebe e-mail quando a visita é marcada, só quando é remarcada e quando o técnico sai | Enviar um aviso com o dia e a hora, com opção de desligar |
| 2 | Marcar a visita dentro da OS não muda a previsão da OS no escritório | Atualizar a previsão junto, como já faz a Agenda ao arrastar |
| 3 | A página do boleto não tem volta para o portal (boletos não foram tocados) | Pôr "Voltar às faturas" para quem veio do portal |
| 4 | O mesmo chamado aparece como "Aguardando agendamento" no Início e "Aguardando atendimento" em Chamados | Usar "Aguardando agendamento" nos dois enquanto não houver data |
| 5 | O relatório diz "1 de 1 equipamento atendido" e "Atividade 1" mesmo com um só | Mostrar a contagem só a partir de dois |

Seguem em aberto as dúvidas já registradas em `portal-cinco-clientes-24-12.md` e na varredura da rede.
