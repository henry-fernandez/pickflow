// Pantalla para almacenero, experto y área de apoyo: sus tareas son parte del flujo de
// faltantes, que llega en la etapa 2 (REQUISITOS 10).
import { AppHeader } from './components/AppHeader.tsx';

export function NotAvailablePage() {
  return (
    <>
      <AppHeader />
      <p className="page-message">
        Las tareas de tu rol estarán disponibles cuando se incorpore el flujo de faltantes.
      </p>
    </>
  );
}
