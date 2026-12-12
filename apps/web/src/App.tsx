// Rutas de la aplicación: cada rol tiene su pantalla y solo puede entrar a la suya.
import { Navigate, Route, Routes } from 'react-router';
import { LoginPage } from './auth/LoginPage.tsx';
import { RequireRole } from './auth/RequireRole.tsx';
import { ROLE_HOME_PATHS } from './auth/rolePaths.ts';
import { useSession } from './auth/sessionContext.ts';
import { DispatcherPage } from './dispatcher/DispatcherPage.tsx';
import { ExpertPage } from './expert/ExpertPage.tsx';
import { NotAvailablePage } from './NotAvailablePage.tsx';
import { PickerPage } from './picker/PickerPage.tsx';
import { WarehousePage } from './warehouse/WarehousePage.tsx';

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        path="/dispatcher"
        element={
          <RequireRole roles={['dispatcher']}>
            <DispatcherPage />
          </RequireRole>
        }
      />
      <Route
        path="/picker"
        element={
          <RequireRole roles={['picker']}>
            <PickerPage />
          </RequireRole>
        }
      />
      <Route
        path="/warehouse"
        element={
          <RequireRole roles={['warehouse_clerk']}>
            <WarehousePage />
          </RequireRole>
        }
      />
      <Route
        path="/expert"
        element={
          <RequireRole roles={['expert']}>
            <ExpertPage />
          </RequireRole>
        }
      />
      <Route
        path="/not-available"
        element={
          <RequireRole roles={['support_area']}>
            <NotAvailablePage />
          </RequireRole>
        }
      />
      {/* Cualquier otra dirección, incluida la raíz, lleva a la pantalla que corresponde. */}
      <Route path="*" element={<HomeRedirect />} />
    </Routes>
  );
}

function HomeRedirect() {
  const { user, isLoading } = useSession();
  if (isLoading) {
    return <p className="page-message">Cargando…</p>;
  }
  return <Navigate to={user ? ROLE_HOME_PATHS[user.role] : '/login'} replace />;
}
