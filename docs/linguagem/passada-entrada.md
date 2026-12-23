# Passada de linguagem (11): entrada pública, teste grátis, assinatura e primeiro acesso

Data: 22/12/2026. Critério: quem nunca viu o Frivo entende em 10 segundos o que é, para quem é e o próximo passo. Sem exagero, sem promessa que o sistema não cumpre e com o preço e o cancelamento claros. A referência de tom é o Conta Azul, sem copiar frases.

Cada promessa foi conferida no código antes de ficar: o PMOC com ART, aviso e renovação, o leitor de etiqueta, o app sem sinal, a importação por planilha e as regras do teste e do cancelamento (#1346).

## O que vale hoje (base das frases)

| Assunto | Regra real | Onde |
|---|---|---|
| Teste grátis | Sem cartão. Os dias vêm do plano: 30 no Completo, e o Essencial não tem teste. O painel do dono muda os dias | #1346 |
| Fim do teste | Nada é cobrado sem a escolha da forma de pagamento. Sem assinar, o sistema fica somente leitura, com a exportação liberada. Nada é apagado | #1346 |
| Preço | Mensal, por plano: R$ 397 (Essencial) e R$ 697 (Completo), definidos pelo dono no painel. O cartão do plano mostra o valor antes do cadastro | #1346 e #1431 |
| Cancelamento | Feito pelo dono do Frivo, a pedido da empresa. O uso segue até o fim do mês pago; depois, somente leitura. Termos de uso: a qualquer momento, sem reembolso do mês pago e sem cláusula de multa | #1346 e /termos |

## Na master (neste PR)

### Página de vendas (`/`)

| Onde | Antes | Depois |
|---|---|---|
| Botão principal | Teste grátis por 7 dias | Começar teste grátis |
| Abaixo do botão | Sem cartão de crédito. Cancele quando quiser. | Sem cartão de crédito. Nada é cobrado sem a escolha do plano. |
| Subtítulo do topo | …num só lugar. Rápido, profissional e especializado no seu setor — não é mais um sistema genérico. | …num só lugar. O técnico usa o app no celular, mesmo sem sinal. |
| A dor | Gerir uma empresa de climatização não precisa ser um caos de papel e planilha. | Gestão de climatização sem papel e sem planilha solta. |
| A dor, item | PMOC vencendo e você correndo atrás de documento. | PMOC vencendo e documento atrasado. |
| A dor, fecho | O Frivo resolve tudo isso — num lugar só, do jeito do seu setor. | O Frivo junta tudo num lugar só, com as rotinas da climatização. |
| OS | Da abertura da OS ao serviço na palma da mão do técnico. / Agende, distribua… funciona até sem internet. | Da abertura da OS ao serviço no celular do técnico. / Agenda, equipe e acompanhamento num lugar só… mesmo sem sinal. |
| PMOC | PMOC que gera as manutenções sozinho. Exigência legal, resolvida. | PMOC com as manutenções geradas no cronograma. |
| Equipamentos | …tenha todo o histórico. O técnico lê o QR em campo e já sabe tudo. | Cadastro pela foto da etiqueta, QR Code e histórico completo. Em campo, o técnico lê o QR e vê a ficha do equipamento. |
| Mapa | Veja onde sua equipe está. | Onde a equipe está. |
| Por que o Frivo | Rápido como precisa ser. Especializado como o seu setor merece. | Feito para climatização, do campo ao financeiro. |
| Simples e rápido | Sem burocracia; qualquer um usa sem treinamento. | Telas curtas e o app do técnico em poucos toques. |
| Origem | Três parágrafos com "a gente", "nosso" e "pra você viver melhor" | Três frases impessoais com o mesmo fato. O depoimento do fundador é citação real e não mudou |
| Como funciona | Crie sua conta · Cadastre clientes e equipe (Ajudamos a importar.) · Comece a abrir OS hoje mesmo | Cadastro da empresa · Equipe e clientes (Por planilha, na Implantação.) · Primeira OS |
| Planos | Comece grátis. Escolha o plano quando decidir. / 7 dias grátis, sem cartão. / Planos conforme o tamanho da operação. | Teste grátis. Depois, plano mensal. / Teste sem cartão de crédito: nada é cobrado sem a escolha do plano. / Plano mensal pelo tamanho da equipe: técnicos e usuários do escritório. / Sem fidelidade e sem multa. Ao cancelar, o uso segue até o fim do mês pago. |
| Perguntas (as 6 do briefing) | Pra quem é? · Funciona offline no campo? · Tem teste grátis? Sim — 7 dias grátis… | Para quem é? · Funciona sem sinal, no campo? · Sim, sem cartão de crédito. No fim do teste, nada é cobrado sem a escolha do plano. |
| Chamada final | Pare de perder tempo com papelada. Comece hoje. / 7 dias grátis, sem cartão. Em minutos você abre sua primeira OS. | O teste grátis começa hoje. / Sem cartão de crédito. Clientes e equipe entram por planilha. |
| Legendas dos prints | Dashboard · Calendário de OS · App do técnico | Painel · Agenda de OS · App do colaborador |

O número de dias saiu da página: cada plano tem o seu (30, 0 ou o do cupom), e o cartão do plano mostra os dias antes do cadastro.

### Perguntas frequentes (`/faq`)

| Onde | Antes | Depois |
|---|---|---|
| Ainda com dúvida? | Fale com a gente pelo WhatsApp [número] ou pelo e-mail [e-mail]. Teremos prazer em ajudar. | E-mail contato@… (e o WhatsApp, quando configurado), em horário comercial. O texto do molde aparecia na tela |
| Última atualização | [data] | 22/12/2026 |
| Tem teste grátis? | Sim — 7 dias grátis… Dá para experimentar com calma antes de decidir. | Sim, sem cartão de crédito. No fim do teste, nada é cobrado sem a escolha do plano e da forma de pagamento. |
| Quais são os planos? | …Você pode ver os detalhes na página de planos ou falar com a gente… (a página de planos não existe) | Planos mensais pelo tamanho da equipe: técnicos e usuários do escritório. Alguns recursos, como a Frivo IA, ficam só nos planos maiores. |
| Suporte | O suporte é por WhatsApp e e-mail. A gente ajuda… | Por WhatsApp e e-mail, em horário comercial, da configuração inicial ao dia a dia. |
| Trazer dados | …para você não começar do zero; o suporte orienta… | Sim. A Implantação importa clientes, equipamentos, produtos, colaboradores e contratos por planilha, com o modelo de cada uma. |
| Cancelar | Você pode cancelar quando quiser. …por um período, para você não perder nada. | A qualquer momento, sem multa, pelo contato do Frivo. O uso segue até o fim do mês pago. Depois, o sistema fica somente leitura, com a exportação dos dados liberada. |
| Demais respostas | "você", "seus", "a gente", travessões | Voz impessoal, mesmo conteúdo |

## Em PR aberto (frase pronta em comentário, sem push)

### Cadastro público (#1431)

| Onde | Antes | Depois |
|---|---|---|
| Subtítulo de /teste-gratis | Sem cartão de crédito. A empresa entra com o plano escolhido e os dados já cadastrados. | Gestão de OS, PMOC, equipe em campo e financeiro para empresas de climatização. Sem cartão de crédito. |
| Preço no cartão do plano | R$ 697,00 por mês | R$ 697,00 por mês, depois do teste |
| Abaixo dos planos (novo) | (nada sobre o fim do teste nem sobre cancelar) | No fim do teste, nada é cobrado sem a escolha da forma de pagamento. Sem fidelidade e sem multa para cancelar. |
| Consulta do CNPJ, erros | CNPJ inválido. Deve conter 14 dígitos. · A consulta do CNPJ demorou demais. Tente novamente. · Erro inesperado ao consultar CNPJ. Tente novamente. | CNPJ inválido: são 14 dígitos. · A Receita Federal não respondeu. Tente de novo ou preencha à mão. · Não foi possível consultar o CNPJ. Tente de novo ou preencha à mão. |
| Sem rede (formulário e senha) | Erro de conexão. | Sem conexão. Tente de novo. |
| E-mail de confirmação | Joana, o cadastro… está quase pronto. … Plano escolhido para o teste grátis: Completo. | Olá, Joana. Falta confirmar o e-mail… ao Frivo, o sistema de gestão para empresas de climatização. … Teste grátis do plano Completo por 30 dias, sem cartão. Depois, R$ 697,00 por mês, só com a escolha da forma de pagamento. |
| Página provisória (cadastro desligado) | Use por 7 dias · ajudamos a importar clientes e equipe · Quero testar o Frivo por 7 dias | Teste o Frivo · Clientes e equipe entram por planilha · Quero testar o Frivo |

"Preencha à mão" é verdade: o pedido não exige a consulta da Receita, só a consulta recusa CNPJ baixado.

### Assinatura (#1346)

| Onde | Antes | Depois |
|---|---|---|
| E-mail do fim do teste | Para continuar usando sem interrupção, escolha o plano e a forma de pagamento… | Plano Completo: R$ 697,00 por mês. Para continuar, escolha a forma de pagamento (cartão, Pix ou boleto)… |
| Plano e assinatura (novo, abaixo de Planos) | (não diz como cancelar) | Sem fidelidade e sem multa. Para cancelar, fale com o Frivo: o uso segue até o fim do mês pago. |
| E-mail de cancelamento (novo) | Hoje a empresa não recebe nada quando o dono cancela | Frivo: assinatura cancelada. Uso normal até dd/mm/aaaa. Depois, somente leitura, com a exportação liberada. Nenhum dado é apagado. |

Os e-mails do fim do desconto e do reajuste já dizem a data, o valor e o que muda: ficam.

## Primeiro acesso

Depois de criar a senha, a pessoa cai na Implantação (prints `mantido-t06-*`). A tela é curta, com a próxima etapa em destaque e o porquê na ⓘ, e fica como está. A Implantação está em três PRs abertos.

Fica a falta de uma linha: em nenhum lugar do primeiro acesso aparece o teste ("Teste grátis do plano Completo até 20/01/2027"). A faixa do topo só aparece nos últimos 7 dias. A proposta foi ao #1431.

## Decisões registradas

- **"Pronto (N)" da câmera do app:** fica. Ao tocar, a câmera fecha e a limpeza começa (decisão do Edione, 22/12).
- **Teste do sino que depende da hora:** entra no #1425.

## Para decidir (texto legal ou número de preço)

- **Termos de uso:** a seção 4 diz "Teste grátis: 7 (sete) dias", mas o plano Completo tem 30 e o Essencial não tem teste. Texto legal não foi mexido. Proposta: "Teste grátis: conforme o plano escolhido, sem necessidade de cartão de crédito."
- **Termos e Política de Privacidade:** a data aparece como "[data]" e "[data de publicação]" na tela. Falta a data de publicação.
- **Preço na página de vendas:** hoje a home não mostra valor. Proposta: depois do #1346, a seção Planos lê os planos do cadastro (nome, valor e dias), sem número escrito no código.

## Prints

Em `docs/linguagem/prints/passada-11/`, com dados de demonstração (Gelo Norte, Frio Sul e Polar Climatização, todas fictícias). Os do #1431 e do #1346 foram tirados da branch deles, no banco local, com as frases aplicadas só na cópia local. A consulta da Receita não sai deste ambiente: por isso o print do CNPJ mostra o erro.

- `antes-*` e `depois-*`: home, FAQ, formulário do teste grátis, erros, consulta do CNPJ, "confira o e-mail" e Plano e assinatura.
- `e1-*`, `e2-*` e `e3-*`: e-mails de confirmação, de fim do teste e de cancelamento (este só tem depois).
- `mantido-*`: criar senha e primeiro acesso (Implantação).
- `comparacao-topo-home-390.png`: o topo da home no celular, lado a lado.
