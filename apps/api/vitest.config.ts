// Configuración de las pruebas de la API.
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Prepara la base de pruebas una vez, antes de todos los archivos de prueba.
    globalSetup: './src/testing/globalSetup.ts',
    // Los archivos comparten la base de pruebas: correrlos uno tras otro evita que se pisen los datos.
    fileParallelism: false,
  },
});
