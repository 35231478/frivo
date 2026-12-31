# Fechar a OS falando: as frases de teste

Gerado pelo teste `tests/unit/frivo-ia-fechar-os-frases-pg.test.ts`, contra o banco de teste (agora = terça, 15/12/2026, 10:00). Clientes, OS e materiais são fictícios.

**O que foi medido:** o caminho do Frivo, da frase ao cartão. O modelo é simulado e passa os nomes como foram ditos, com o erro junto. O Frivo confere se houve pedido, acha a OS e o material, converte a unidade, marca os passos e, na dúvida, pergunta. O cartão conta como certo quando tudo bate: OS, passos marcados, material, vencimento e o que falta.

**O que não foi medido:** a leitura da frase pela IA de verdade, que a CI não chama.

Com o gabarito conferido, a primeira medição deu 54 de 62. As 8 erradas eram abreviação, erro de digitação, "gás" e hífen no nome do produto, e foram corrigidas no código. As mesmas frases serviram para medir e para corrigir: frase nova pode errar.

| Jeito de falar | Cartão certo |
| --- | --- |
| voz | 12 de 12 |
| abreviação | 12 de 12 |
| erro de digitação | 10 de 10 |
| termo comum | 10 de 10 |
| parecidos | 8 de 8 |
| falta algo | 10 de 10 |
| Todas | 62 de 62 |

## Frase por frase

| # | Jeito | Frase | O que o chat prepara |
| --- | --- | --- | --- |
| 1 | voz | fecha a os do santa clara usei dois metros de tubo manda o relatório e o boleto para o dia dez | OS-201 · Informar o material usado, Concluir a OS, Faturar, Enviar o relatório da OS · 2 m de Tubo de cobre 1/4 · vence 10/01 · falta em Emitir boleto: A cobrança só libera com a nota autorizada. Peça o boleto depois dela. |
| 2 | voz | conclui a ordem de serviço do hospital santa clara e manda o relatório pro cliente | OS-201 · Concluir a OS, Enviar o relatório da OS |
| 3 | voz | terminei no sabor da serra usei um capacitor de trinta e cinco e oitocentos gramas de fluido | OS-205 · Informar o material usado, Concluir a OS · 1 un de Capacitor 35 µF 440 V, 0,8 kg de Fluido refrigerante R-410A |
| 4 | voz | pode encerrar a os da padaria pão quente e fatura para o dia quinze de janeiro | OS-202 · Concluir a OS, Faturar · vence 15/01 |
| 5 | voz | fecha a duzentos e um fatura e emite a nota | OS-201 · Concluir a OS, Faturar, Emitir NFS-e · vence 14/01 |
| 6 | voz | finaliza a preventiva da escola horizonte troquei dois filtros | OS-204 · Informar o material usado, Concluir a OS · 2 un de Filtro G4 600 x 600 |
| 7 | voz | dá baixa na os do sabor da serra gastei três metros de tubo de cobre e uma fita isolante e já fatura | OS-205 · Informar o material usado, Concluir a OS, Faturar · 3 m de Tubo de cobre 1/4, 1 un de Fita isolante · vence 14/01 |
| 8 | voz | encerra a os da escola horizonte que a ana fez hoje | OS-204 · Concluir a OS |
| 9 | voz | acabei o serviço no santa clara usei meio quilo de fluido refrigerante | OS-201 · Informar o material usado, Concluir a OS · 0,5 kg de Fluido refrigerante R-410A |
| 10 | voz | conclui a os do restaurante sabor da serra emite a nota e manda o relatório | OS-205 · Concluir a OS, Faturar, Emitir NFS-e, Enviar o relatório da OS · vence 14/01 |
| 11 | voz | fecha a os do split da uti do santa clara | OS-201 · Concluir a OS |
| 12 | voz | termina a os da câmara fria da padaria e fatura | OS-202 · Concluir a OS, Faturar · vence 14/01 |
| 13 | abreviação | fecha OS-201, 2m tubo, relatório | OS-201 · Informar o material usado, Concluir a OS, Enviar o relatório da OS · 2 m de Tubo de cobre 1/4 |
| 14 | abreviação | conclui os 202 + fatura 20/01 | OS-202 · Concluir a OS, Faturar · vence 20/01 |
| 15 | abreviação | fecha sta clara, 1 cap 35, 2 m tubo cobre, fatura | OS-201 · Informar o material usado, Concluir a OS, Faturar · 1 un de Capacitor 35 µF 440 V, 2 m de Tubo de cobre 1/4 · vence 14/01 |
| 16 | abreviação | encerra os pad pão quente | OS-202 · Concluir a OS |
| 17 | abreviação | fecha os esc. horizonte sala 1 | OS-203 · Concluir a OS |
| 18 | abreviação | finaliza os205 c/ rel. e NF | OS-205 · Concluir a OS, Faturar, Emitir NFS-e, Enviar o relatório da OS · vence 14/01 |
| 19 | abreviação | conclui a 204, 2 filtro g4 | OS-204 · Informar o material usado, Concluir a OS · 2 un de Filtro G4 600 x 600 |
| 20 | abreviação | fecha os rest. sabor da serra 800g r410a | OS-205 · Informar o material usado, Concluir a OS · 0,8 kg de Fluido refrigerante R-410A |
| 21 | abreviação | fecha 201 fat + nf + bol dia 10 | OS-201 · Concluir a OS, Faturar, Emitir NFS-e · vence 10/01 · falta em Emitir boleto: A cobrança só libera com a nota autorizada. Peça o boleto depois dela. |
| 22 | abreviação | conclui OS 205 1 pç correia a42 | OS-205 · Informar o material usado, Concluir a OS · 1 un de Correia A-42 |
| 23 | abreviação | encerra a OS do cliente 11.222.333/0001-81 | OS-201 · Concluir a OS |
| 24 | abreviação | fecha os da escola 14/12 | OS-203 · Concluir a OS |
| 25 | erro de digitação | fexa a os do santa clra usei 2 metro de tudo de cobre | OS-201 · Informar o material usado, Concluir a OS · 2 m de Tubo de cobre 1/4 |
| 26 | erro de digitação | conclue a os da padria pao qente e fatura | OS-202 · Concluir a OS, Faturar · vence 14/01 |
| 27 | erro de digitação | feixa a os do sabor da sera, 1 capasitor 35, manda o relatorio | OS-205 · Informar o material usado, Concluir a OS, Enviar o relatório da OS · 1 un de Capacitor 35 µF 440 V |
| 28 | erro de digitação | encerar a os 201 e emitir a nota | OS-201 · Concluir a OS, Faturar, Emitir NFS-e · vence 14/01 |
| 29 | erro de digitação | finalisa a os da escola orizonte da preventva | OS-204 · Concluir a OS |
| 30 | erro de digitação | fecha a os do ospital santa clara 500 grama de fluido refrijerante | OS-201 · Informar o material usado, Concluir a OS · 0,5 kg de Fluido refrigerante R-410A |
| 31 | erro de digitação | concluí a os do restaurnte sabor da serra uzei 2 fitas isolamte | OS-205 · Informar o material usado, Concluir a OS · 2 un de Fita isolante |
| 32 | erro de digitação | fecha a os da ecola horizonte sala 1 com 1 fltro g4 | OS-203 · Informar o material usado, Concluir a OS · 1 un de Filtro G4 600 x 600 |
| 33 | erro de digitação | termina a os do santa clara e mnda o relatoro | OS-201 · Concluir a OS, Enviar o relatório da OS |
| 34 | erro de digitação | da baxa na os 202 e fatura pro dia 5 | OS-202 · Concluir a OS, Faturar · vence 05/01 |
| 35 | termo comum | fecha a os do santa clara, coloquei 800 gramas de gás, manda o laudo | OS-201 · Informar o material usado, Concluir a OS, Enviar o relatório da OS · 0,8 kg de Fluido refrigerante R-410A |
| 36 | termo comum | encerra o chamado do sabor da serra e cobra o cliente | OS-205 · Concluir a OS, Faturar · vence 14/01 |
| 37 | termo comum | terminei a visita do santa clara, botei 1 kg de gás r410 | OS-201 · Informar o material usado, Concluir a OS · 1 kg de Fluido refrigerante R-410A |
| 38 | termo comum | fecha o serviço da padaria pão quente e gera a medição | OS-202 · Concluir a OS, Faturar · vence 14/01 |
| 39 | termo comum | dá por encerrado o chamado 205 e manda a nfse | OS-205 · Concluir a OS, Faturar, Emitir NFS-e · vence 14/01 |
| 40 | termo comum | finaliza a os do sabor da serra, foi 1 correia, manda o relatório técnico | OS-205 · Informar o material usado, Concluir a OS, Enviar o relatório da OS · 1 un de Correia A-42 |
| 41 | termo comum | fecha a os do santa clara com 150 cm de tubo | OS-201 · Informar o material usado, Concluir a OS · 1,5 m de Tubo de cobre 1/4 |
| 42 | termo comum | conclui a 201, usei 2 unidades do capacitor 35 e uma fita | OS-201 · Informar o material usado, Concluir a OS · 2 un de Capacitor 35 µF 440 V, 1 un de Fita isolante |
| 43 | termo comum | fecha o atendimento da escola horizonte na cantina, trocamos 3 filtros, e gera a cobrança | OS-204 · Informar o material usado, Concluir a OS, Faturar · 3 un de Filtro G4 600 x 600 · vence 14/01 |
| 44 | termo comum | conclui a os da padaria e emite a nota fiscal | OS-202 · Concluir a OS, Faturar · vence 14/01 · falta em Emitir NFS-e: Endereço do cliente: logradouro, número, bairro, cidade, UF, CEP. |
| 45 | parecidos | fecha a os da escola horizonte | Pergunta qual OS: OS-203; OS-204 |
| 46 | parecidos | conclui a os do bom preço | Pergunta qual cliente: Mercado Bom Preço; Mercado Bom Preço Filial |
| 47 | parecidos | fecha a os do santa clara, usei 1 capacitor | Pergunta qual material: Capacitor 35 µF 440 V; Capacitor 45 µF 440 V |
| 48 | parecidos | encerra a os da escola e manda o relatório | Pergunta qual OS: OS-203; OS-204 |
| 49 | parecidos | fecha a os do mercado com 2 m de tubo | Pergunta qual cliente: Mercado Bom Preço; Mercado Bom Preço Filial |
| 50 | parecidos | fecha a os 201 da padaria pão quente | Avisa: A OS-201 é de Santa Clara, e não de "padaria pão quente". |
| 51 | parecidos | fecha a os do hospital são lucas | Avisa: Nenhum cliente ativo encontrado com "hospital são lucas". |
| 52 | parecidos | conclui a os 999 | Avisa: OS 999 não encontrada. |
| 53 | falta algo | fecha a os do vida plena e manda o relatório | OS-206 · nenhum passo marcado · falta em Concluir a OS: Nenhum equipamento atendido na visita. · falta em Enviar o relatório da OS: Nenhum contato marcado para receber o relatório por e-mail. |
| 54 | falta algo | conclui a os da padaria pão quente e manda o relatório | OS-202 · Concluir a OS · falta em Enviar o relatório da OS: Nenhum contato marcado para receber o relatório por e-mail. |
| 55 | falta algo | fecha a os do santa clara, troquei o compressor scroll, e fatura | OS-201 · Concluir a OS · falta em Informar o material usado: Nenhum produto com "compressor scroll" no cadastro. |
| 56 | falta algo | terminei no sabor da serra, usei tubo | OS-205 · Informar o material usado, Concluir a OS · ? m de Tubo de cobre 1/4 |
| 57 | falta algo | fecha a 201 com 1 rolo de tubo de cobre | OS-201 · Informar o material usado, Concluir a OS · ? m de Tubo de cobre 1/4 |
| 58 | falta algo | encerra a os 204 da escola horizonte e manda o relatório | OS-204 · Concluir a OS · falta em Enviar o relatório da OS: O cliente recebe o relatório só por WhatsApp. Envie pela tela da OS. |
| 59 | falta algo | conclui a os da padaria pão quente, emite a nota e o boleto | OS-202 · Concluir a OS, Faturar · vence 14/01 · falta em Emitir NFS-e: Endereço do cliente: logradouro, número, bairro, cidade, UF, CEP. · falta em Emitir boleto: A cobrança só libera com a nota autorizada. Peça o boleto depois dela. |
| 60 | falta algo | fecha a os 207 e fatura | OS-207 · Concluir a OS · falta em Faturar: A OS não tem item com valor a cobrar. |
| 61 | falta algo | fecha a os 201 e manda o boleto | OS-201 · Concluir a OS, Faturar · vence 14/01 · falta em Emitir boleto: A cobrança só libera com a nota autorizada. Peça o boleto depois dela. |
| 62 | falta algo | conclui a os 208 do bom preço filial | OS-208 · nenhum passo marcado · falta em Concluir a OS: A visita de 20/12 às 08:00 ainda não aconteceu. |
