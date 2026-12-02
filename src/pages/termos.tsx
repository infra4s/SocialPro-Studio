import { Link } from "react-router-dom";
import { LegalPage, legalHead, CONTACT_EMAIL } from "@/components/legal-page";


function Page() {
  return (
    <LegalPage title="Termos de Serviço">
      <p>Ao criar uma conta ou usar o 4Scale Social, você concorda com estes termos.</p>
      <h2>1. O serviço</h2>
      <p>O 4Scale Social permite conectar contas profissionais do Instagram e Páginas do Facebook, criar, aprovar, agendar e publicar conteúdo, e acompanhar o status das publicações.</p>
      <h2>2. Sua conta</h2>
      <ul>
        <li>Você é responsável por manter sua senha em sigilo e pelas ações feitas com sua conta.</li>
        <li>Cada usuário pertence a uma única organização; administradores controlam membros e funções.</li>
      </ul>
      <h2>3. Contas conectadas e conteúdo</h2>
      <ul>
        <li>Você declara ter autorização para gerenciar as contas que conectar.</li>
        <li>Você é responsável pelo conteúdo publicado e deve seguir os Termos e Políticas da Meta, do Instagram e do Facebook.</li>
        <li>É proibido publicar conteúdo ilegal, ofensivo, enganoso ou que viole direitos de terceiros.</li>
      </ul>
      <h2>4. Disponibilidade</h2>
      <p>Buscamos manter o serviço disponível, mas publicações dependem das APIs da Meta e podem falhar por motivos externos. Falhas são exibidas no painel e no histórico.</p>
      <h2>5. Suspensão e encerramento</h2>
      <p>Podemos suspender contas que violem estes termos. Você pode encerrar sua conta a qualquer momento — veja <Link to="/exclusao-de-dados">Exclusão de dados</Link>.</p>
      <h2>6. Privacidade</h2>
      <p>O tratamento de dados segue a nossa <Link to="/privacidade">Política de Privacidade</Link>.</p>
      <h2>7. Contato</h2>
      <p>Dúvidas: <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>. Estes termos são regidos pelas leis do Brasil.</p>
    </LegalPage>
  );
}

export default Page;
