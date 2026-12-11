// Pantalla de inicio de sesión. Después de entrar, lleva a cada usuario a la pantalla de su rol.
import { loginSchema } from '@pickflow/shared';
import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { ApiError } from '../api.ts';
import styles from './LoginPage.module.css';
import { ROLE_HOME_PATHS } from './rolePaths.ts';
import { useSession } from './sessionContext.ts';

export function LoginPage() {
  const { user, isLoading, login } = useSession();
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (isLoading) {
    return <p className="page-message">Cargando…</p>;
  }
  // Quien ya tiene sesión no necesita ver el login.
  if (user) {
    return <Navigate to={ROLE_HOME_PATHS[user.role]} replace />;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // Se valida con el mismo esquema que usa la API, para avisar antes de enviar.
    const result = loginSchema.safeParse({ username, password });
    if (!result.success) {
      setErrorMessage(result.error.issues[0]?.message ?? 'Datos inválidos');
      return;
    }

    setErrorMessage(null);
    setIsSubmitting(true);
    try {
      const loggedUser = await login(result.data);
      await navigate(ROLE_HOME_PATHS[loggedUser.role], { replace: true });
    } catch (error) {
      setErrorMessage(
        error instanceof ApiError ? error.message : 'No se pudo conectar con el servidor',
      );
      setIsSubmitting(false);
    }
  }

  return (
    <main className={styles.page}>
      <form className={styles.card} onSubmit={handleSubmit} noValidate>
        <h1 className={styles.title}>PickFlow</h1>
        <p className={styles.subtitle}>Inicia sesión con tu cuenta</p>

        <label className={styles.field}>
          Usuario
          <input
            className={styles.input}
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            autoComplete="username"
            autoCapitalize="none"
            autoFocus
          />
        </label>

        <label className={styles.field}>
          Contraseña
          <input
            className={styles.input}
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="current-password"
          />
        </label>

        {errorMessage && (
          <p className={styles.error} role="alert">
            {errorMessage}
          </p>
        )}

        <button className="button button-primary" type="submit" disabled={isSubmitting}>
          {isSubmitting ? 'Entrando…' : 'Entrar'}
        </button>
      </form>
    </main>
  );
}
