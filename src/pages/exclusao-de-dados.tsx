import { LegalPage, legalHead, CONTACT_EMAIL } from "@/components/legal-page";


function Page() {
  return (
    <LegalPage title="Instruções para Exclusão de Dados">
      <p>Você pode remover seus dados do 4Scale Social a qualquer momento, de uma das formas abaixo.</p>
      <h2>1. Desconectar uma conta do Instagram ou Facebook</h2>
      <ul>
        <li>Entre no 4Scale Social e abra a página <strong>Contas</strong>.</li>
        <li>Na conta desejada, clique em <strong>Remover</strong>. O token de acesso e os dados da conta são apagados.</li>
      </ul>
      <h2>2. Remover o app pela Meta</h2>
      <ul>
        <li>No Instagram: Configurações → Segurança → Apps e sites → remova o 4Scale Social.</li>
        <li>No Facebook: Configurações → Integrações comerciais → remova o 4Scale Social.</li>
      </ul>
      <h2>3. Excluir toda a sua conta</h2>
      <p>Envie um e-mail para <a href={`mailto:${CONTACT_EMAIL}?subject=Exclus%C3%A3o%20de%20dados`}>{CONTACT_EMAIL}</a> com o assunto "Exclusão de dados", a partir do e-mail cadastrado. Excluiremos sua conta, contas conectadas, tokens, mídias e publicações em até 30 dias e confirmaremos por e-mail.</p>
      <h2>O que é mantido</h2>
      <p>Apenas registros exigidos por lei podem ser mantidos pelo prazo legal, sem uso para outros fins.</p>
    </LegalPage>
  );
}

export default Page;
