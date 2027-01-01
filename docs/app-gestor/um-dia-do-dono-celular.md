# Um dia inteiro do dono, só pelo celular

Das 7h às 18h, em 390 × 844 e 360 × 800, no dia 05/01/2027. Empresa de demonstração, dados fictícios. WhatsApp, e-mail,
boleto e nota simulados: nada foi enviado. O tempo é o do roteiro, com a pausa entre um toque e outro.

| Tarefa | Antes | Depois | O que atrapalhava |
|---|---|---|---|
| Ver o dia às 7h | 0 toque | 0 toque | Nada no Início dizia que um chamado era urgente |
| Chamado urgente: ler e escolher o técnico | 5 toques, 2 rolagens, 15 s | 4 toques, 1 rolagem, 15 s | A descrição e a urgência vinham depois da sugestão de horário |
| Técnico atrasado: trocar a equipe da visita | 6 toques, 3 rolagens, 23 s | 5 toques, 2 rolagens, 21 s | O lápis abria a OS, e o segundo lápis ficava duas telas abaixo |
| Cliente liga e pergunta a situação | 2 toques, 14 letras, 9 s | igual | Nada |
| Aprovar o desconto de um orçamento | 6 toques (360: 1 rolagem), 18 s | 4 toques, 10 s | O pedido não aparecia no sino |
| Ver o pedido de compra | 4 toques | igual | Pedido sem fornecedor só anda pela edição ¹ |
| Conferir a OS concluída | 5 toques, 3 rolagens, 15 s | igual | Nada |
| Ver as fotos na conferência | 1 toque, 1 rolagem, outra aba, e a volta | 1 toque, sem sair | A aba Anexos fica fora da vista |
| Aprovar e faturar | 2 toques, 9 s | igual | Nada |
| Mandar a cobrança | 1 toque, 7 s, até a prévia | igual | Nada |
| Dar baixa em um recebimento | 2 toques, 1 rolagem, 11 s | igual | Nada |
| Lançar a despesa com a foto do cupom | 2 toques, 9 s, até a foto no Anexo | igual | Com a leitura fora do ar, a tela não dizia onde a foto estava, ou a perdia |
| Ver quanto sobra no mês | 3 toques, 1 rolagem, 9 s | igual | O número fica no fim do Fluxo de caixa ¹ |

¹ Anotado para decisão: não é defeito da tela.

**Zoom e computador:** nenhuma tarefa pediu. Na DRE, a tabela rola para o lado e o resultado fica no fim da página.

| Correção | Onde |
|---|---|
| Chamado urgente no topo do sino e no cartão do Início; uma só solicitação abre direto | `lib/solicitacoes.ts`, `lib/alertas/`, `components/solicitacoes/solicitacoes-client.tsx`, em PR próprio |
| Desconto a aprovar no sino e nas Pendências | `lib/orcamentos/aprovacao-desconto-server.ts`, em PR próprio |
| "Não iniciada há 35 min" em Equipe hoje (quem não está em outra visita) e no topo da OS; lápis das Atividades direto na edição | `lib/os/ficha/situacao.ts`, `components/dashboard/secoes.tsx` |
| Fotos em tela cheia dentro do painel Conferir | `components/os/conferir/painel-conferir.tsx`, em PR próprio |
| Foto não lida guardada no Anexo | `components/financeiro/lancamento/`, em PR próprio |
| Palavra só parecida não responde item do checklist ("gastei" não é "gás") | `lib/ia/contar.ts`, em PR próprio |
