// Pantalla para el área de apoyo: sus tareas son un paso del flujo de faltantes que todavía no
// está (REQUISITOS 10).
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
